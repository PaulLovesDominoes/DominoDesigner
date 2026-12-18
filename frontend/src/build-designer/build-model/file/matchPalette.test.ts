import { describe, expect, it } from "vitest";

import {
  createSeedInventory,
  MAX_COLOR_NAME_LENGTH,
  type InventoryEntry,
} from "../../../domino-inventory/object-model";
import type { ReadonlyDominoColorsByCell } from "../../dominoes/colorMemory";
import { HIDDEN_COLOR_FLAG } from "../../dominoes/object-model";
import { createEmptyBuildModel } from "../object-model";
import type { BuildModelInPaletteNumbers, BuildModelJsonPaletteEntry } from "./buildModelJson";
import {
  buildImportPlan,
  proposeInventoryEntriesForAllPaletteColors,
  type UserChoiceForPaletteColor,
} from "./matchPalette";

// ── Helpers ──

/** One of the user's inventory entries, plain unless told otherwise. */
function makeInventoryEntry(inventoryNumber: number, fields: Partial<InventoryEntry> = {}): InventoryEntry {
  return {
    inventoryNumber: inventoryNumber,
    gdcid: `GDCtest${inventoryNumber}`,
    colorName: `Color ${inventoryNumber}`,
    color: "#808080",
    formFactor: "dd:pro",
    material: "dd:plastic",
    finish: "dd:standard",
    brand: "dd:other",
    available: 10,
    shortcut: "",
    notes: "",
    ...fields,
  };
}

/** One palette entry of an imported file, plain unless told otherwise. */
function makePaletteEntry(fields: Partial<BuildModelJsonPaletteEntry> = {}): BuildModelJsonPaletteEntry {
  return {
    name: "Red",
    hex: "e80000",
    brand: "dd:other",
    material: "dd:plastic",
    finish: "dd:standard",
    formFactor: "dd:pro",
    ...fields,
  };
}

/**
 * An imported build design just read, with the given palette.
 * `dominoPaletteColors` are the palette colors of one element's dominoes, for
 * the domino counts.
 */
function makeBuildModelWithPalette(
  paletteEntryByNumber: Record<number, BuildModelJsonPaletteEntry>,
  dominoPaletteColors: number[] = [],
): BuildModelInPaletteNumbers {
  const { description, ddObjects, rootId } = createEmptyBuildModel();
  const paletteColorByCell = new Map(
    dominoPaletteColors.map((paletteColor, cellId) => [cellId, paletteColor]),
  ) as unknown as ReadonlyDominoColorsByCell;
  return {
    kind: "build",
    description,
    ddObjects,
    rootId,
    dominoColorsInPaletteNumbers: { "DDO-2": paletteColorByCell },
    palette: new Map(
      Object.entries(paletteEntryByNumber).map(([paletteKey, paletteEntry]) => [Number(paletteKey), paletteEntry]),
    ),
  };
}

/** The proposal for a build design with a single palette color. */
const proposeForOnePaletteEntry = (paletteEntry: BuildModelJsonPaletteEntry, inventoryEntries: InventoryEntry[]) =>
  proposeInventoryEntriesForAllPaletteColors(makeBuildModelWithPalette({ 1: paletteEntry }), inventoryEntries)[0];

// ── Proposing ──

describe("proposeInventoryEntriesForAllPaletteColors", () => {
  it("matches the same GDCID first, even an inventory entry of another hex, name and finish", () => {
    const inventoryEntries = [
      makeInventoryEntry(1, { color: "#e80000" }),
      makeInventoryEntry(2, { gdcid: "GDCmine", finish: "dd:metallic" }),
    ];
    const inventoryProposal = proposeForOnePaletteEntry(makePaletteEntry({ gdcid: "GDCmine" }), inventoryEntries);
    expect(inventoryProposal).toMatchObject({ matchReason: "gdcid", proposedInventoryNumber: 2 });
    // A match of another finish isn't among the ordinary selectable entries, so it is put first.
    expect(inventoryProposal.selectableInventoryEntries[0].inventoryNumber).toBe(2);
  });

  it("doesn't match a GDCID in another form factor", () => {
    const inventoryEntries = [makeInventoryEntry(1, { gdcid: "GDCmine", formFactor: "dd:mini", color: "#e80000" })];
    expect(proposeForOnePaletteEntry(makePaletteEntry({ gdcid: "GDCmine" }), inventoryEntries).matchReason).toBe(
      "new",
    );
  });

  it("matches the same hex", () => {
    const inventoryEntries = [makeInventoryEntry(1, { color: "#e80000", colorName: "Fire" })];
    expect(proposeForOnePaletteEntry(makePaletteEntry(), inventoryEntries)).toMatchObject({
      matchReason: "sameColor",
      proposedInventoryNumber: 1,
    });
  });

  it("requires the same finish", () => {
    const inventoryEntries = [makeInventoryEntry(1, { color: "#e80000", finish: "dd:metallic" })];
    expect(proposeForOnePaletteEntry(makePaletteEntry(), inventoryEntries).matchReason).toBe("new");
  });

  it("breaks ties by brand, then material, then the lowest number", () => {
    const inventoryEntries = [
      makeInventoryEntry(5, { color: "#e80000", brand: "dd:other", material: "dd:plastic" }),
      makeInventoryEntry(6, { color: "#e80000", brand: "dd:h5", material: "dd:wood" }),
      makeInventoryEntry(7, { color: "#e80000", brand: "dd:h5", material: "dd:plastic" }),
      makeInventoryEntry(8, { color: "#e80000", brand: "dd:h5", material: "dd:plastic" }),
    ];
    const h5Plastic = makePaletteEntry({ brand: "dd:h5", material: "dd:plastic" });
    expect(proposeForOnePaletteEntry(h5Plastic, inventoryEntries).proposedInventoryNumber).toBe(7);
    const h5Wood = makePaletteEntry({ brand: "dd:h5", material: "dd:wood" });
    expect(proposeForOnePaletteEntry(h5Wood, inventoryEntries).proposedInventoryNumber).toBe(6);
    const lionPlastic = makePaletteEntry({ brand: "dd:lion", material: "dd:plastic" });
    expect(proposeForOnePaletteEntry(lionPlastic, inventoryEntries).proposedInventoryNumber).toBe(5);
  });

  it("prefers the same name with a close color over a nearer color with another name", () => {
    const inventoryEntries = [
      makeInventoryEntry(1, { colorName: "Dark Red", color: "#c10000" }),
      makeInventoryEntry(2, { colorName: "Crimson", color: "#cc0000" }),
    ];
    const inventoryProposal = proposeForOnePaletteEntry(
      makePaletteEntry({ name: "  CRIMSON ", hex: "c00000" }),
      inventoryEntries,
    );
    expect(inventoryProposal).toMatchObject({ matchReason: "sameName", proposedInventoryNumber: 2 });
  });

  it("doesn't match the same name when the color is far away", () => {
    const inventoryEntries = [makeInventoryEntry(1, { colorName: "Red", color: "#0000ff" })];
    expect(proposeForOnePaletteEntry(makePaletteEntry(), inventoryEntries).matchReason).toBe("new");
  });

  it("takes the nearest close color", () => {
    const inventoryEntries = [
      makeInventoryEntry(1, { color: "#e80a08" }),
      makeInventoryEntry(2, { color: "#d81010" }),
    ];
    expect(proposeForOnePaletteEntry(makePaletteEntry({ name: "Scarlet" }), inventoryEntries)).toMatchObject({
      matchReason: "close",
      proposedInventoryNumber: 1,
    });
  });

  it("adds the palette color when no inventory entry is close", () => {
    const inventoryProposal = proposeForOnePaletteEntry(
      makePaletteEntry({ name: "Cyan", hex: "00ffff" }),
      createSeedInventory(),
    );
    expect(inventoryProposal).toMatchObject({ matchReason: "new", proposedInventoryNumber: null });
    // Every default inventory entry is still selectable, nearest first — cyan
    // being so light, the nearest is White rather than Teal.
    expect(inventoryProposal.selectableInventoryEntries.length).toBe(createSeedInventory().length);
    expect(inventoryProposal.selectableInventoryEntries[0].colorName).toBe("White");
  });

  it("doesn't trust a default color's GDCID on a palette color that has been changed", () => {
    const changedRed = makePaletteEntry({ gdcid: "GDC2", hex: "123456" });
    expect(proposeForOnePaletteEntry(changedRed, createSeedInventory()).matchReason).not.toBe("gdcid");
    const realRed = makePaletteEntry({ gdcid: "GDC2" });
    expect(proposeForOnePaletteEntry(realRed, createSeedInventory()).matchReason).toBe("gdcid");
  });

  it("marks a palette color of an unknown form factor unusable", () => {
    expect(
      proposeForOnePaletteEntry(makePaletteEntry({ formFactor: "dd:giant" }), createSeedInventory()),
    ).toMatchObject({
      matchReason: "unusable",
      proposedInventoryNumber: null,
      selectableInventoryEntries: [],
    });
  });

  it("notes brand, material or finish values the app doesn't know", () => {
    const oddPaletteEntry = makePaletteEntry({ brand: "acme:best", finish: "acme:satin" });
    expect(proposeForOnePaletteEntry(oddPaletteEntry, []).fieldsAddedAsOther).toEqual(["brand", "finish"]);
  });

  it("proposes a color in Other Dominoes matched by its GDCID", () => {
    const inventoryEntries = [makeInventoryEntry(1, { gdcid: "GDCmine", color: "#e80000", inOtherDominoes: true })];
    expect(proposeForOnePaletteEntry(makePaletteEntry({ gdcid: "GDCmine" }), inventoryEntries)).toMatchObject({
      matchReason: "gdcid",
      proposedInventoryNumber: 1,
    });
  });

  it("never proposes or offers a color in Other Dominoes matched any other way", () => {
    const inventoryEntries = [makeInventoryEntry(1, { color: "#e80000", inOtherDominoes: true })];
    const inventoryProposal = proposeForOnePaletteEntry(makePaletteEntry(), inventoryEntries);
    expect(inventoryProposal.matchReason).toBe("new");
    expect(inventoryProposal.selectableInventoryEntries).toEqual([]);
  });

  it("counts each palette color's dominoes, leaving out hidden ones", () => {
    const buildModel = makeBuildModelWithPalette(
      { 1: makePaletteEntry(), 2: makePaletteEntry({ name: "Blue", hex: "0000ff" }) },
      [1, 1, 2, HIDDEN_COLOR_FLAG, 0, 1],
    );
    const inventoryProposals = proposeInventoryEntriesForAllPaletteColors(buildModel, []);
    expect(inventoryProposals.map((inventoryProposal) => inventoryProposal.dominoCountUsingPaletteColor)).toEqual([
      3, 1,
    ]);
  });
});

// ── Building the plan ──

describe("buildImportPlan", () => {
  /** Proposes for the palette, then builds the plan with the given user choices. */
  const buildPlanFor = (
    paletteEntryByNumber: Record<number, BuildModelJsonPaletteEntry>,
    inventoryEntries: InventoryEntry[],
    userChoiceByPaletteNumber: Map<number, UserChoiceForPaletteColor> = new Map(),
    addedColorComment = "",
  ) =>
    buildImportPlan(
      proposeInventoryEntriesForAllPaletteColors(makeBuildModelWithPalette(paletteEntryByNumber), inventoryEntries),
      userChoiceByPaletteNumber,
      inventoryEntries,
      50,
      addedColorComment,
    );

  it("uses the proposals where the user changed nothing", () => {
    const inventoryEntries = [makeInventoryEntry(1, { color: "#e80000" })];
    const importPlan = buildPlanFor({ 4: makePaletteEntry() }, inventoryEntries);
    expect(importPlan.inventoryNumberByPaletteNumber).toEqual(new Map([[4, 1]]));
    expect(importPlan.addedInventoryEntries).toEqual([]);
    expect(importPlan.nextInventoryNumber).toBe(50);
  });

  it("uses a color in Other Dominoes matched by GDCID, adding nothing", () => {
    const inventoryEntries = [makeInventoryEntry(1, { gdcid: "GDCmine", inOtherDominoes: true })];
    const importPlan = buildPlanFor({ 4: makePaletteEntry({ gdcid: "GDCmine" }) }, inventoryEntries);
    expect(importPlan.inventoryNumberByPaletteNumber).toEqual(new Map([[4, 1]]));
    expect(importPlan.addedInventoryEntries).toEqual([]);
  });

  it("follows the user's choices", () => {
    const inventoryEntries = [
      makeInventoryEntry(1, { color: "#e80000" }),
      makeInventoryEntry(2, { color: "#0000ff" }),
    ];
    const importPlan = buildPlanFor(
      { 4: makePaletteEntry(), 5: makePaletteEntry({ name: "Cyan", hex: "00ffff" }) },
      inventoryEntries,
      new Map([
        [4, 2],
        [5, 1],
      ]),
    );
    expect(importPlan.inventoryNumberByPaletteNumber).toEqual(new Map([[4, 2], [5, 1]]));
    expect(importPlan.addedInventoryEntries).toEqual([]);
  });

  it("adds a new inventory entry with the palette entry's details, numbered from the counter", () => {
    const importPlan = buildPlanFor(
      { 4: makePaletteEntry({ gdcid: "GDCtheirs", name: "Cyan", hex: "00ffff", brand: "dd:h5" }) },
      [],
      new Map(),
      "  From Bob's build  ",
    );
    expect(importPlan.addedInventoryEntries).toEqual([
      expect.objectContaining({
        inventoryNumber: 50,
        gdcid: "GDCtheirs",
        colorName: "Cyan",
        color: "#00ffff",
        formFactor: "dd:pro",
        brand: "dd:h5",
        available: 0,
        notes: "From Bob's build",
        inOtherDominoes: true,
      }),
    ]);
    expect(importPlan.inventoryNumberByPaletteNumber).toEqual(new Map([[4, 50]]));
    expect(importPlan.nextInventoryNumber).toBe(51);
  });

  it("gives an added inventory entry a new GDCID when the palette's is already in the inventory", () => {
    const inventoryEntries = [makeInventoryEntry(1, { gdcid: "GDCmine", color: "#e80000" })];
    const importPlan = buildPlanFor(
      { 4: makePaletteEntry({ gdcid: "GDCmine" }) },
      inventoryEntries,
      new Map([[4, "new"]]),
    );
    expect(importPlan.addedInventoryEntries[0].gdcid).not.toBe("GDCmine");
    expect(importPlan.addedInventoryEntries[0].gdcid).toMatch(/^GDC[0-9a-z]+$/);
  });

  it("gives a changed default color a new GDCID", () => {
    const importPlan = buildPlanFor(
      { 4: makePaletteEntry({ gdcid: "GDC2", hex: "00ffff" }) },
      [],
      new Map([[4, "new"]]),
    );
    expect(importPlan.addedInventoryEntries[0].gdcid).not.toBe("GDC2");
  });

  it("adds palette colors that are plainly the same color once", () => {
    const cyan = makePaletteEntry({ name: "Cyan", hex: "00ffff" });
    const importPlan = buildPlanFor({ 4: cyan, 5: { ...cyan, name: " cyan" } }, []);
    expect(importPlan.addedInventoryEntries).toHaveLength(1);
    expect(importPlan.inventoryNumberByPaletteNumber).toEqual(new Map([[4, 50], [5, 50]]));
  });

  it("adds palette colors sharing a GDCID but not a form factor separately", () => {
    const proRed = makePaletteEntry({ gdcid: "GDCshared" });
    const miniRed = makePaletteEntry({ gdcid: "GDCshared", formFactor: "dd:mini" });
    const importPlan = buildPlanFor({ 4: proRed, 5: miniRed }, []);
    expect(importPlan.addedInventoryEntries).toHaveLength(2);
    const [addedProRed, addedMiniRed] = importPlan.addedInventoryEntries;
    expect(addedProRed).toMatchObject({ formFactor: "dd:pro", gdcid: "GDCshared" });
    // The second can't take a GDCID the first already holds.
    expect(addedMiniRed.formFactor).toBe("dd:mini");
    expect(addedMiniRed.gdcid).not.toBe("GDCshared");
    expect(importPlan.inventoryNumberByPaletteNumber).toEqual(new Map([[4, 50], [5, 51]]));
  });

  it("makes an unknown brand, material or finish Other", () => {
    const oddPaletteEntry = makePaletteEntry({ brand: "acme:best", material: "acme:resin", finish: "acme:satin" });
    expect(buildPlanFor({ 4: oddPaletteEntry }, []).addedInventoryEntries[0]).toMatchObject({
      brand: "dd:other",
      material: "dd:other",
      finish: "dd:other",
    });
  });

  it("leaves a palette color of an unknown form factor out", () => {
    const importPlan = buildPlanFor({ 4: makePaletteEntry({ formFactor: "dd:giant" }) }, []);
    expect(importPlan.inventoryNumberByPaletteNumber.size).toBe(0);
    expect(importPlan.addedInventoryEntries).toEqual([]);
  });

  it("gives added inventory entries shortcuts no other entry has", () => {
    const inventoryEntries = [makeInventoryEntry(1, { shortcut: "RD", color: "#000000" })];
    const importPlan = buildPlanFor(
      {
        4: makePaletteEntry({ name: "Ruddy", hex: "00ffff" }),
        5: makePaletteEntry({ name: "Rudd", hex: "ff00ff" }),
      },
      inventoryEntries,
    );
    const addedShortcuts = importPlan.addedInventoryEntries.map((addedInventoryEntry) => addedInventoryEntry.shortcut);
    expect(addedShortcuts).not.toContain("RD");
    expect(new Set(addedShortcuts).size).toBe(2);
  });

  it("cuts a long name to fit the inventory", () => {
    const importPlan = buildPlanFor({ 4: makePaletteEntry({ name: "A".repeat(40), hex: "00ffff" }) }, []);
    expect(importPlan.addedInventoryEntries[0].colorName).toHaveLength(MAX_COLOR_NAME_LENGTH);
  });
});
