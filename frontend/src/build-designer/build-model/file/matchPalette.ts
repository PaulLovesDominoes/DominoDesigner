/**
 * Deciding which inventory entry each of an imported build design's palette
 * colors becomes (spec §4.6).
 *
 * **Two look-alike structures meet here, so every name says which one it
 * means.** A *palette entry* comes from the file being imported: it records
 * what one of the file's color numbers meant when the build design was saved.
 * An *inventory entry* is one of this user's own colors. The two share most of
 * their fields — name, color, brand, material, finish, form factor — so a bare
 * `entry` or `gdcid` would leave the reader guessing which side it belongs to.
 *
 * A palette entry is matched by what it says the color *was* — its GDCID, its
 * color, its name, its kind of domino — never by its number, which only meant
 * something in the inventory that saved it.
 *
 * The work comes in two halves, both pure (nothing here reads or writes the
 * store), so the import dialog can show the result and let the user change it
 * before anything happens:
 *
 * 1. `proposeInventoryEntriesForAllPaletteColors`, when the file has just been
 *    read: an automatic choice of inventory entry for every palette color, and
 *    the alternatives the user may pick instead.
 * 2. `buildImportPlan`, when the user presses Import: the choices as the user
 *    left them, turned into the colors to add to the inventory and the table
 *    `toInventoryNumbers` reads.
 */

import { hexToRgbBytes } from "../../../utils/color";
import { FORM_FACTOR_IDS, type FormFactorId } from "../../../form-factors/registry";
import { generateInventoryShortcut } from "../../../domino-inventory/shortcuts";
// How near a palette color and an inventory color must be to count as "close".
import { CLOSE_COLOR_DISTANCE } from "../../../domino-inventory/closeColors";
import {
  BRAND_OPTIONS,
  FINISH_OPTIONS,
  MATERIAL_OPTIONS,
  MAX_COLOR_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  isAlteredDefaultColor,
  newGdcid,
  type InventoryBrand,
  type InventoryEntry,
  type InventoryFinish,
  type InventoryMaterial,
} from "../../../domino-inventory/object-model";
import { perceptualOklabDistance } from "../../domino-coloring/color-distance/perceptualOklab";
import { isHiddenColorId, withoutHiddenColorId } from "../../dominoes/object-model";
import type { BuildModelInPaletteNumbers, BuildModelJsonPaletteEntry } from "./buildModelJson";

/**
 * Why a palette color was given the inventory entry it was proposed.
 * - `gdcid`: the inventory entry has the same GDCID, so it is the very same
 *   inventory row (see the GDCID in domino-inventory/object-model.ts);
 * - `sameColor`: the inventory entry has the same hex;
 * - `sameName`: the inventory entry has the same name, and a close color;
 * - `close`: the inventory entry is the nearest one with a close color;
 * - `new`: no inventory entry qualified, so the palette color is to be added
 *   to the inventory as a new entry;
 * - `unusable`: the palette color's form factor is one this app doesn't know,
 *   so it can be neither matched nor added, and its dominoes come in
 *   unassigned.
 */
export type InventoryMatchReason = "gdcid" | "sameColor" | "sameName" | "close" | "new" | "unusable";

/**
 * For one palette color: the inventory entry proposed for it, why, and the
 * other inventory entries the user may pick instead. One of these is one row
 * of the import dialog's table.
 */
export interface InventoryProposalForPaletteColor {
  paletteNumber: number;
  paletteEntry: BuildModelJsonPaletteEntry;
  /** How many dominoes in the build design have this palette color (hidden ones excluded). */
  dominoCountUsingPaletteColor: number;
  matchReason: InventoryMatchReason;
  /** The inventory entry proposed, or null when the reason is `new` or `unusable`. */
  proposedInventoryNumber: number | null;
  /**
   * The inventory entries the user may pick instead, for the row's dropdown,
   * nearest color first: every inventory entry of the same form factor and
   * finish, plus the GDCID match if that one is not among them (it may have
   * had its finish changed).
   */
  selectableInventoryEntries: InventoryEntry[];
  /**
   * The palette entry's fields ("brand", "material", "finish") holding a value
   * this app doesn't know. If the palette color is added to the inventory,
   * each of these becomes Other.
   */
  fieldsAddedAsOther: Array<"brand" | "material" | "finish">;
}

/**
 * What the user set one palette color's row to in the import dialog: an
 * inventory entry's number, or "new" to add the palette color to the
 * inventory.
 */
export type UserChoiceForPaletteColor = number | "new";

// ── Proposing ──

/**
 * Proposes an inventory entry for every palette color of a build design just
 * read from a file, for the import dialog to show and the user to change.
 * Called once, after the file has been read and before the dialog opens.
 *
 * Returns one proposal per palette color, in palette-number order. Each holds
 * the proposed inventory entry (or "add as new", or "can't be used"), the
 * reason it was chosen, how many dominoes use the palette color, and the
 * inventory entries the user may pick instead.
 *
 * For each palette color, these are tried in turn, and the first to find an
 * inventory entry wins:
 *
 * 1. an inventory entry with the same GDCID;
 * 2. among inventory entries of the same form factor and finish, one
 *    with the same hex;
 * 3. then one with the same name and a close color;
 * 4. then the nearest one with a close color;
 * 5. and otherwise the palette color is to be added to the inventory.
 *
 * Form factor is a hard rule throughout, since an element's form factor is
 * saved with it and cannot change. Finish is required too, except for a GDCID
 * match, which names the inventory row itself and so still holds after its
 * finish has been corrected. Ties are broken by the same brand, then the same
 * material, then the lowest inventory number.
 */
export function proposeInventoryEntriesForAllPaletteColors(
  buildModelInPaletteNumbers: BuildModelInPaletteNumbers,
  inventoryEntries: readonly InventoryEntry[],
): InventoryProposalForPaletteColor[] {
  const dominoCountPerPaletteNumber = countDominoesPerPaletteNumber(buildModelInPaletteNumbers);
  const inventoryEntryByNumber = new Map(
    inventoryEntries.map((inventoryEntry) => [inventoryEntry.inventoryNumber, inventoryEntry]),
  );
  // Every inventory entry's color converted to OKLab once, here,
  // rather than again for every palette color it is measured against.
  const preparedInventoryColors = perceptualOklabDistance.prepare(inventoryEntries);

  const paletteNumbersInOrder = [...buildModelInPaletteNumbers.palette.keys()].sort((a, b) => a - b);

  // For each palette color, find the proposed inventory entry and why.
  return paletteNumbersInOrder.map((paletteNumber): InventoryProposalForPaletteColor => {
    const paletteEntry = buildModelInPaletteNumbers.palette.get(paletteNumber)!;
    // The parts of the proposal that don't depend on which inventory entry is chosen.
    const proposalBasics = {
      paletteNumber,
      paletteEntry,
      dominoCountUsingPaletteColor: dominoCountPerPaletteNumber.get(paletteNumber) ?? 0,
      fieldsAddedAsOther: unknownPaletteFields(paletteEntry),
    };

    // A form factor this app doesn't know means no inventory entry can ever
    // match the palette color, and it can't be added either.
    if (!isFormFactorId(paletteEntry.formFactor)) {
      return {
        ...proposalBasics,
        matchReason: "unusable",
        proposedInventoryNumber: null,
        selectableInventoryEntries: [],
      };
    }

    // The inventory entry with the palette color's GDCID, if there is one —
    // the same inventory row, wherever it has got to since. Same form factor
    // only, which is the one thing a GDCID match still has to agree on. It may
    // be a color in Other Dominoes, which stays there.
    const paletteGdcid = trustedPaletteGdcid(paletteEntry);
    const gdcidInventoryMatch =
      paletteGdcid === undefined
        ? undefined
        : inventoryEntries.find(
            (inventoryEntry) =>
              inventoryEntry.gdcid === paletteGdcid &&
              inventoryEntry.formFactor === paletteEntry.formFactor,
          );

    // List the inventory entries of the same form factor and finish,
    // each with its distance from the palette color, nearest first (then the
    // tie-breaks: same brand, same material, lowest number). Steps 2 to 4 all
    // pick from this list, and it is also what the row's dropdown offers.
    const paletteColorInOklab = perceptualOklabDistance.sample(...hexToRgbBytes(`#${paletteEntry.hex}`));
    const sameSizeAndFinishInventoryEntries: InventoryCandidate[] = preparedInventoryColors
      .map((preparedInventoryColor) => ({
        inventoryEntry: inventoryEntryByNumber.get(preparedInventoryColor.inventoryNumber)!,
        distanceFromPaletteColor: perceptualOklabDistance.distanceTo(
          preparedInventoryColor,
          paletteColorInOklab,
        ),
      }))
      // Only the colors the user owns are matched or offered here. A color in
      // Other Dominoes is found only by the GDCID match above.
      .filter(
        ({ inventoryEntry }) =>
          !inventoryEntry.inOtherDominoes &&
          inventoryEntry.formFactor === paletteEntry.formFactor &&
          inventoryEntry.finish === paletteEntry.finish,
      )
      .sort((first, second) => compareInventoryCandidates(first, second, paletteEntry));

    // The dropdown's list: the same entries, plus the GDCID match at the top
    // if it isn't already there (it may be of another finish).
    const selectableInventoryEntries = sameSizeAndFinishInventoryEntries.map(
      ({ inventoryEntry }) => inventoryEntry,
    );
    if (gdcidInventoryMatch && !selectableInventoryEntries.includes(gdcidInventoryMatch)) {
      selectableInventoryEntries.unshift(gdcidInventoryMatch);
    }

    const proposeInventoryEntry = (
      matchReason: InventoryMatchReason,
      inventoryEntry: InventoryEntry,
    ): InventoryProposalForPaletteColor => ({
      ...proposalBasics,
      matchReason,
      proposedInventoryNumber: inventoryEntry.inventoryNumber,
      selectableInventoryEntries,
    });

    // Step 1: the same GDCID.
    if (gdcidInventoryMatch) return proposeInventoryEntry("gdcid", gdcidInventoryMatch);

    // The metric hands back squared distances (it never takes the square
    // root, which can't change which color is nearest), so the threshold is
    // squared to match.
    const isCloseToPaletteColor = (distanceFromPaletteColor: number) =>
      distanceFromPaletteColor <= CLOSE_COLOR_DISTANCE ** 2;
    const paletteHex = `#${paletteEntry.hex}`;
    const paletteColorName = comparableColorName(paletteEntry.name);

    // Step 2: the same hex.
    const sameColorCandidate = sameSizeAndFinishInventoryEntries.find(
      ({ inventoryEntry }) => inventoryEntry.color === paletteHex,
    );
    if (sameColorCandidate) return proposeInventoryEntry("sameColor", sameColorCandidate.inventoryEntry);

    // Step 3: the same name and a close color. The list is nearest first, so
    // the first found is the nearest of them.
    const sameNameCandidate = sameSizeAndFinishInventoryEntries.find(
      ({ inventoryEntry, distanceFromPaletteColor }) =>
        comparableColorName(inventoryEntry.colorName) === paletteColorName &&
        isCloseToPaletteColor(distanceFromPaletteColor),
    );
    if (sameNameCandidate) return proposeInventoryEntry("sameName", sameNameCandidate.inventoryEntry);

    // Step 4: the nearest close color, whatever its name.
    const closeCandidate = sameSizeAndFinishInventoryEntries.find(({ distanceFromPaletteColor }) =>
      isCloseToPaletteColor(distanceFromPaletteColor),
    );
    if (closeCandidate) return proposeInventoryEntry("close", closeCandidate.inventoryEntry);

    // Step 5: nothing qualified, so the palette color is to be added.
    return {
      ...proposalBasics,
      matchReason: "new",
      proposedInventoryNumber: null,
      selectableInventoryEntries,
    };
  });
}

/** An inventory entry being considered for a palette color, with how far its color is from it. */
interface InventoryCandidate {
  inventoryEntry: InventoryEntry;
  distanceFromPaletteColor: number;
}

/**
 * How many dominoes use each palette number, across every element of the
 * build design. A hidden domino has no color, so it isn't counted.
 */
function countDominoesPerPaletteNumber(
  buildModelInPaletteNumbers: BuildModelInPaletteNumbers,
): Map<number, number> {
  const dominoCountPerPaletteNumber = new Map<number, number>();
  // For each element's colors, then for each of its dominoes' palette colors…
  for (const paletteColorByCell of Object.values(buildModelInPaletteNumbers.dominoColorsInPaletteNumbers)) {
    for (const paletteColor of paletteColorByCell.values()) {
      if (isHiddenColorId(paletteColor)) continue;
      const paletteNumber = withoutHiddenColorId(paletteColor);
      // …count it, unless it is unassigned (0).
      if (paletteNumber !== 0) {
        dominoCountPerPaletteNumber.set(
          paletteNumber,
          (dominoCountPerPaletteNumber.get(paletteNumber) ?? 0) + 1,
        );
      }
    }
  }
  return dominoCountPerPaletteNumber;
}

/**
 * The palette entry's GDCID if it can be trusted, or undefined. One that
 * claims to be a default color but no longer matches it is not trusted (see
 * isAlteredDefaultColor): it is someone's changed version, and must neither
 * match the real default nor be added to the inventory under its GDCID.
 */
function trustedPaletteGdcid(paletteEntry: BuildModelJsonPaletteEntry): string | undefined {
  const paletteGdcid = paletteEntry.gdcid;
  if (paletteGdcid === undefined) return undefined;
  const isAlteredDefault = isAlteredDefaultColor({
    ...paletteEntry,
    gdcid: paletteGdcid,
    color: `#${paletteEntry.hex}`,
  });
  return isAlteredDefault ? undefined : paletteGdcid;
}

/**
 * The order inventory candidates are listed in for a palette color: nearest
 * color first, then the same brand as the palette entry, then the same
 * material, then the lowest inventory number. Negative means `first` comes
 * first, as Array.sort expects.
 */
function compareInventoryCandidates(
  first: InventoryCandidate,
  second: InventoryCandidate,
  paletteEntry: BuildModelJsonPaletteEntry,
): number {
  if (first.distanceFromPaletteColor !== second.distanceFromPaletteColor) {
    return first.distanceFromPaletteColor - second.distanceFromPaletteColor;
  }
  // 0 when the inventory entry agrees with the palette entry, 1 when it
  // doesn't, so an agreeing one sorts first.
  const differsFromPalette = (inventoryEntry: InventoryEntry, field: "brand" | "material") =>
    inventoryEntry[field] === paletteEntry[field] ? 0 : 1;
  return (
    differsFromPalette(first.inventoryEntry, "brand") - differsFromPalette(second.inventoryEntry, "brand") ||
    differsFromPalette(first.inventoryEntry, "material") -
      differsFromPalette(second.inventoryEntry, "material") ||
    first.inventoryEntry.inventoryNumber - second.inventoryEntry.inventoryNumber
  );
}

/** Color names compare without regard to capitals or surrounding spaces. */
const comparableColorName = (colorName: string) => colorName.trim().toLowerCase();

function isFormFactorId(value: string): value is FormFactorId {
  return (FORM_FACTOR_IDS as readonly string[]).includes(value);
}

/** The palette entry's brand, material and finish fields whose value this app doesn't know. */
function unknownPaletteFields(
  paletteEntry: BuildModelJsonPaletteEntry,
): InventoryProposalForPaletteColor["fieldsAddedAsOther"] {
  const unknownFields: InventoryProposalForPaletteColor["fieldsAddedAsOther"] = [];
  if (!(BRAND_OPTIONS as readonly string[]).includes(paletteEntry.brand)) unknownFields.push("brand");
  if (!(MATERIAL_OPTIONS as readonly string[]).includes(paletteEntry.material)) unknownFields.push("material");
  if (!(FINISH_OPTIONS as readonly string[]).includes(paletteEntry.finish)) unknownFields.push("finish");
  return unknownFields;
}

// ── Building the plan ──

/** What an import does, once the user has made their choices. */
export interface ImportPlan {
  /** Palette number -> the inventory number it becomes, for toInventoryNumbers. */
  inventoryNumberByPaletteNumber: Map<number, number>;
  /** The new inventory entries to add, in palette-number order. */
  addedInventoryEntries: InventoryEntry[];
  /** The inventory's number counter once those are added. */
  nextInventoryNumber: number;
}

/**
 * Turns the import dialog's rows, as the user left them, into what the import
 * does: which inventory number each palette number becomes, and which new
 * inventory entries to add. Called when the user confirms the import (and
 * once before that, only to count the entries to be added).
 *
 * `userChoiceByPaletteNumber` holds the rows the user changed; every other row
 * keeps its proposal.
 *
 * Every palette color set to "new" becomes a new inventory entry in Other
 * Dominoes: none available, with `addedColorComment` as its notes, a shortcut no other entry
 * has, and the palette entry's GDCID — unless the inventory already has that
 * GDCID (the user chose "new" even though it matched by GDCID, or the
 * inventory has it in another form factor), in which case it gets a new one,
 * since GDCIDs are unique within an inventory. Palette colors that are plainly
 * the same color share one new inventory entry.
 */
export function buildImportPlan(
  inventoryProposals: readonly InventoryProposalForPaletteColor[],
  userChoiceByPaletteNumber: ReadonlyMap<number, UserChoiceForPaletteColor>,
  inventoryEntries: readonly InventoryEntry[],
  nextInventoryNumber: number,
  addedColorComment: string,
): ImportPlan {
  const inventoryNumberByPaletteNumber = new Map<number, number>();
  const addedInventoryEntries: InventoryEntry[] = [];
  // Each new inventory entry under the key of the palette color it came from,
  // so a second palette color with the same key shares it.
  const addedInventoryEntryBySamePaletteColorKey = new Map<string, InventoryEntry>();
  // What the inventory already holds, plus whatever this import adds, so no
  // new entry takes a GDCID or shortcut that is already spoken for.
  const gdcidsInInventory = new Set(inventoryEntries.map((inventoryEntry) => inventoryEntry.gdcid));
  const shortcutsInInventory = new Set(inventoryEntries.map((inventoryEntry) => inventoryEntry.shortcut));
  const addedColorNotes = addedColorComment.trim().slice(0, MAX_NOTES_LENGTH);
  let nextNumberToGive = nextInventoryNumber;

  // For each palette color, record the inventory number it becomes, adding a
  // new inventory entry where the row says "new".
  for (const inventoryProposal of inventoryProposals) {
    const { paletteEntry, paletteNumber } = inventoryProposal;

    // An unusable palette color gets no inventory number, so its dominoes
    // come in unassigned.
    if (inventoryProposal.matchReason === "unusable" || !isFormFactorId(paletteEntry.formFactor)) continue;

    // The user's choice for this row, or else the proposal.
    const userChoice: UserChoiceForPaletteColor =
      userChoiceByPaletteNumber.get(paletteNumber) ?? inventoryProposal.proposedInventoryNumber ?? "new";
    if (userChoice !== "new") {
      inventoryNumberByPaletteNumber.set(paletteNumber, userChoice);
      continue;
    }

    // "new": reuse the inventory entry already added for the same palette
    // color, if any. The same GDCID and form factor mean the same color;
    // failing a GDCID, every field must agree. Form factor is in both keys
    // because an element may only be colored from its own form factor, and a
    // hand-edited file could give one GDCID to colors of two form factors.
    const paletteGdcid = trustedPaletteGdcid(paletteEntry);
    const samePaletteColorKey =
      paletteGdcid !== undefined
        ? JSON.stringify([paletteGdcid, paletteEntry.formFactor])
        : JSON.stringify([
        comparableColorName(paletteEntry.name),
        paletteEntry.hex,
        paletteEntry.formFactor,
        paletteEntry.material,
        paletteEntry.finish,
        paletteEntry.brand,
      ]);
    let addedInventoryEntry = addedInventoryEntryBySamePaletteColorKey.get(samePaletteColorKey);

    // Otherwise make the new inventory entry from the palette entry.
    if (!addedInventoryEntry) {
      const colorName = paletteEntry.name.trim().slice(0, MAX_COLOR_NAME_LENGTH);
      const shortcut = generateInventoryShortcut(colorName, shortcutsInInventory);
      if (shortcut !== "") shortcutsInInventory.add(shortcut);
      const addedGdcid =
        paletteGdcid !== undefined && !gdcidsInInventory.has(paletteGdcid) ? paletteGdcid : newGdcid();
      gdcidsInInventory.add(addedGdcid);
      addedInventoryEntry = {
        inventoryNumber: nextNumberToGive++,
        gdcid: addedGdcid,
        colorName,
        color: `#${paletteEntry.hex}`,
        formFactor: paletteEntry.formFactor,
        material: knownValueOrOther<InventoryMaterial>(paletteEntry.material, MATERIAL_OPTIONS),
        finish: knownValueOrOther<InventoryFinish>(paletteEntry.finish, FINISH_OPTIONS),
        brand: knownValueOrOther<InventoryBrand>(paletteEntry.brand, BRAND_OPTIONS),
        available: 0,
        shortcut,
        notes: addedColorNotes,
        // A color a build brought in is someone else's until the user says
        // otherwise, by restoring it to My Dominoes.
        inOtherDominoes: true,
      };
      addedInventoryEntryBySamePaletteColorKey.set(samePaletteColorKey, addedInventoryEntry);
      addedInventoryEntries.push(addedInventoryEntry);
    }
    inventoryNumberByPaletteNumber.set(paletteNumber, addedInventoryEntry.inventoryNumber);
  }

  return {
    inventoryNumberByPaletteNumber,
    addedInventoryEntries,
    nextInventoryNumber: nextNumberToGive,
  };
}

/** The value if the app knows it, otherwise Other — which every one of these lists has. */
function knownValueOrOther<T extends string>(value: string, options: readonly T[]): T {
  return (options as readonly string[]).includes(value) ? (value as T) : ("dd:other" as T);
}
