import { createDDObject, getDominoColorStorage, type DDObject } from "../object-types/registry";
import type { DDObjectId } from "../object-types/base";
import type { ReadonlyDominoColorsByCell } from "../dominoes/colorMemory";
import { withoutHiddenColorId } from "../dominoes/object-model";
import { ownedInventoryEntries, type InventoryEntry } from "../../domino-inventory/object-model";

/**
 * Who and what a design is, as opposed to what is in it — the spec's
 * `description` (notes/Build Model Format.md, §4.2). Two of the spec's members
 * are deliberately absent:
 * - `software` records the program that *wrote* a file, so it is stamped on at
 *   write time rather than carried around in the app;
 * - `name` is the root element's name — for a build, its build plane's — so it
 *   is held there, once, and copied into the file's description when written.
 */
export interface DesignDescription {
  /**
   * The design's global id. Never changes, not even when the design is renamed,
   * which is what lets a link or another document point at it.
   */
  id: string;
  /** When the design was first created, as an ISO-8601 date and time. */
  created: string;
  /**
   * When the design last changed, in the same form. Each save to browser
   * storage brings it up to date (storage/autosave.ts).
   */
  updated: string;
  /**
   * Who made it. `providedName` is whatever the designer typed — unverified.
   * Empty means "the user's own": a build the user makes keeps it empty, and
   * Your Name is filled in only when it is written to a file
   * (buildModelForExport, elementOrigin.ts), so changing Your Name changes it
   * in all of them.
   */
  designer: { providedName: string };
}

/**
 * Everything a design *is*, gathered into one value: what reading the design
 * out of the app produces, and what loading one in consumes. Anything not here
 * is view state — how the design is being looked at — and loading a design
 * resets it (see appStoreSlice.ts's KEPT_ACROSS_DESIGN_LOAD for the few
 * exceptions, and this folder's CLAUDE.md for the rule behind them).
 *
 * This is the app's own in-memory form, not the file format. Turning it into a
 * file — `dd:` type names, hex without its `#`, hidden dominoes as -1, a
 * palette, run-encoded colors — happens at the file boundary, which is a
 * separate step.
 */
export interface BuildModel {
  description: DesignDescription;
  /** The element hierarchy, flat, keyed by id — the same shape the store holds. */
  ddObjects: Record<DDObjectId, DDObject>;
  /** The element at the top of the tree: a build plane, for a whole build. */
  rootId: DDObjectId;
  /**
   * The colors of each element's dominoes: element id -> that element's color
   * map, in the shared `DominoColorsByCell` form (dominoes/colorMemory.ts says
   * what the map holds and who owns what).
   *
   * A color id is **this app's own inventory number**, with the hidden flag
   * (`HIDDEN_COLOR_FLAG`) still added on top of it for a hidden domino. A design
   * arriving from a file must already have been translated into these numbers
   * before it is loaded; this type knows nothing about palettes.
   *
   * The keys are cell ids, which only the element's own type can interpret. Code
   * that writes or reads a file therefore never touches them directly: it goes
   * through the type's color runs, via `getDominoColorStorage` (registry.ts).
   *
   * Only elements with at least one painted domino appear. The map may also
   * hold cells outside the element's current size: color memory keeps those so
   * that shrinking an element and growing it back restores its colors. Reading
   * the colors as runs leaves those out, so they are not saved.
   */
  dominoColors: Record<DDObjectId, ReadonlyDominoColorsByCell>;
  /**
   * Which inventory colors this build offers for coloring (its *active*
   * colors), as inventory numbers. See ActiveColorIds for the "all" form.
   *
   * It belongs to the build rather than the inventory because two builds
   * picked from one domino collection want different colors on hand. It is
   * kept in browser storage with the build, but is not written into files: a
   * file's colors are matched against whoever opens it's own inventory, so its
   * sender's choice would mean nothing there (see activeColorIdsForImport).
   */
  activeColorIds: ActiveColorIds;
}

/**
 * A build's active colors: a list of inventory numbers, or "all" for every
 * color in the inventory.
 *
 * "all" exists only on the way into the app — a new build, a build stored
 * before builds had their own active colors, or an imported one that uses no
 * colors — because the code making those cannot read the inventory. Loading
 * turns it into the list (resolveActiveColorIds), so the store only ever holds
 * a list. That matters: a color added to the inventory afterwards must *not*
 * become active in builds that already exist.
 */
export type ActiveColorIds = readonly number[] | "all";

/**
 * Every inventory number the dominoes in `dominoColors` are painted with,
 * sorted and each listed once. A hidden domino counts for the color under its
 * hidden flag; unpainted dominoes (0) count for nothing.
 */
export function colorIdsUsedIn(dominoColors: Record<DDObjectId, ReadonlyDominoColorsByCell>): number[] {
  const usedColorIds = new Set<number>();
  // Each element's colors, then each painted domino in it.
  for (const colorByCell of Object.values(dominoColors)) {
    for (const colorId of colorByCell.values()) {
      const inventoryNumber = withoutHiddenColorId(colorId);
      if (inventoryNumber !== 0) usedColorIds.add(inventoryNumber);
    }
  }
  return [...usedColorIds].sort((first, second) => first - second);
}

/**
 * Every inventory number the build's *current* dominoes are painted with,
 * sorted and each listed once — the colors "in use". Unlike colorIdsUsedIn,
 * this leaves out the colors color memory still remembers for dominoes a
 * shrink cut off, which are not on the build plane and are not saved. Each
 * element's dominoes are read through its type's color runs, the same walk a
 * save makes. A hidden domino counts for the color under its hidden flag, as
 * unhiding it brings that color back.
 */
export function colorIdsOnCurrentDominoes(
  ddObjects: Record<DDObjectId, DDObject>,
  dominoColors: Record<DDObjectId, ReadonlyDominoColorsByCell>,
): number[] {
  const usedColorIds = new Set<number>();
  // Each element with colors, then each run of its current dominoes, then
  // each domino in the run.
  for (const [elementId, colorByCell] of Object.entries(dominoColors)) {
    const ddObject = ddObjects[elementId];
    const colorStorage = ddObject && getDominoColorStorage(ddObject);
    if (!colorStorage) continue;
    colorStorage.readColorRuns(colorByCell, (_dimensionsIndex, colors, count) => {
      for (let k = 0; k < count; k++) {
        const inventoryNumber = withoutHiddenColorId(colors[k]);
        if (inventoryNumber !== 0) usedColorIds.add(inventoryNumber);
      }
    });
  }
  return [...usedColorIds].sort((first, second) => first - second);
}

/**
 * The active colors of a build arriving from a file: the colors it uses, so the
 * swatch panel offers exactly what the sender painted with — or every color,
 * when it uses none and there is nothing to go on.
 */
export function activeColorIdsForImport(
  dominoColors: Record<DDObjectId, ReadonlyDominoColorsByCell>,
): ActiveColorIds {
  const usedColorIds = colorIdsUsedIn(dominoColors);
  return usedColorIds.length > 0 ? usedColorIds : "all";
}

/**
 * Turns "all" into the list of every color the user owns in `inventoryEntries`
 * — Other Dominoes are left out, being colors the user doesn't have — and a
 * list into a sorted copy of itself. A number for a color no longer in the
 * inventory is kept: it does no harm, and the color may come back with an
 * inventory upload that keeps its number.
 */
export function resolveActiveColorIds(
  activeColorIds: ActiveColorIds,
  inventoryEntries: readonly InventoryEntry[],
): number[] {
  const resolvedColorIds =
    activeColorIds === "all"
      ? ownedInventoryEntries(inventoryEntries).map((entry) => entry.inventoryNumber)
      : [...activeColorIds];
  return resolvedColorIds.sort((first, second) => first - second);
}

/**
 * What every design id starts with, so a quoted id says what kind of thing it
 * is and can't be mistaken for a GDCID. Element ids ("DDO-3") have a hyphen,
 * which tells the two apart.
 */
export const DESIGN_ID_PREFIX = "DD";

// How many random characters follow the prefix. The longest the spec allows,
// since the id is also what keeps an unlisted share link from being guessed.
export const DESIGN_ID_LENGTH = 12;
const DESIGN_ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/**
 * A new global id for a design: DESIGN_ID_PREFIX, then random lowercase
 * letters and digits.
 *
 * The random bytes come from `crypto.getRandomValues`, the browser's
 * cryptographic random number source, rather than `Math.random`, whose output
 * can be predicted. Each byte is mapped onto the alphabet with `%`, which
 * favours the first few characters very slightly (a byte's 256 values don't
 * divide evenly by the alphabet's length)
 * — far too little to matter for an id this long.
 */
export function newDesignId(): string {
  const bytes = new Uint8Array(DESIGN_ID_LENGTH);
  crypto.getRandomValues(bytes);
  let id = DESIGN_ID_PREFIX;
  for (const byte of bytes) id += DESIGN_ID_ALPHABET[byte % DESIGN_ID_ALPHABET.length];
  return id;
}

/**
 * A design id read from a file, with DESIGN_ID_PREFIX added if it lacks it:
 * files written before the prefix existed (v0.3.0) have bare ids.
 *
 * Only an exact uppercase prefix counts. The random part is lowercase only, so
 * a bare id that happens to begin "dd" is still bare, and gets the prefix too.
 */
export function withDesignIdPrefix(designId: string): string {
  return designId.startsWith(DESIGN_ID_PREFIX) ? designId : DESIGN_ID_PREFIX + designId;
}

/**
 * The number the next new element's "DDO-n" id gets: one more than the highest
 * already in `ddObjects`.
 *
 * The build model does not carry this counter — the spec dropped it — so
 * it is worked out whenever a design is loaded. A consequence the spec accepts:
 * deleting the highest-numbered element and loading the design again hands its
 * number out a second time. Ids that don't follow the "DDO-n" pattern are
 * ignored.
 */
export function nextDDObjectNumberFor(ddObjects: Record<DDObjectId, DDObject>): number {
  let highest = 0;
  for (const id of Object.keys(ddObjects)) {
    const match = /^DDO-(\d+)$/.exec(id);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return highest + 1;
}

/**
 * A brand-new, empty design: a single build plane (DDO-1) with nothing on it,
 * no colors, and a description with a fresh id. What the app starts with, and
 * what "new design" loads. The build's name is the plane's default name.
 * Every inventory color is active, which the load resolves into a list.
 */
export function createEmptyBuildModel(): BuildModel {
  const root = createDDObject("buildPlane", "DDO-1");
  const now = new Date().toISOString();
  return {
    description: {
      id: newDesignId(),
      created: now,
      updated: now,
      designer: { providedName: "" },
    },
    ddObjects: { [root.id]: root },
    rootId: root.id,
    dominoColors: {},
    activeColorIds: "all",
  };
}
