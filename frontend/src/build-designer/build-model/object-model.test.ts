import { describe, expect, it } from "vitest";

import type { DominoColorsByCell } from "../dominoes/colorMemory";
import { HIDDEN_COLOR_FLAG } from "../dominoes/object-model";
import { createDDObject, getDominoColorStorage } from "../object-types/registry";
import type { FieldElementDDObject } from "../object-types/fieldElement/object-model";
import { createSeedInventory } from "../../domino-inventory/object-model";
import {
  activeColorIdsForImport,
  colorIdsOnCurrentDominoes,
  colorIdsUsedIn,
  createEmptyBuildModel,
  DESIGN_ID_LENGTH,
  newDesignId,
  resolveActiveColorIds,
  withDesignIdPrefix,
} from "./object-model";

describe("design ids", () => {
  it("are DD and then random lowercase letters and digits", () => {
    expect(newDesignId()).toMatch(new RegExp(`^DD[a-z0-9]{${DESIGN_ID_LENGTH}}$`));
  });

  it("get the prefix when read without it, even one starting with a lowercase dd", () => {
    expect(withDesignIdPrefix("k3v9x0q2m7ab")).toBe("DDk3v9x0q2m7ab");
    expect(withDesignIdPrefix("ddv9x0q2m7ab")).toBe("DDddv9x0q2m7ab");
  });

  it("are left alone when they already have it", () => {
    expect(withDesignIdPrefix("DDk3v9x0q2m7ab")).toBe("DDk3v9x0q2m7ab");
  });
});

/** A color map with the given colors, one domino each, under made-up cell ids. */
function colorsOf(...colorIds: number[]): DominoColorsByCell {
  return new Map(colorIds.map((colorId, cellId) => [cellId, colorId]));
}

describe("colorIdsUsedIn", () => {
  it("lists each color once, sorted, across every element", () => {
    expect(colorIdsUsedIn({ "DDO-2": colorsOf(7, 3, 7), "DDO-3": colorsOf(5, 3) })).toEqual([3, 5, 7]);
  });

  it("counts a hidden domino for the color under it, and a hidden unassigned one for nothing", () => {
    expect(colorIdsUsedIn({ "DDO-2": colorsOf(HIDDEN_COLOR_FLAG + 4, HIDDEN_COLOR_FLAG) })).toEqual([4]);
  });
});

describe("colorIdsOnCurrentDominoes", () => {
  // A field of 3 rows of 4 dominoes: rows -1 to 1, dominoes 2 to 5.
  const field: FieldElementDDObject = {
    ...(createDDObject("fieldElement", "DDO-2") as FieldElementDDObject),
    rows: 3,
    dominoesPerRow: 4,
    originRow: 1,
    originDomino: -2,
  };

  it("lists the colors of the field's current dominoes, hidden ones included", () => {
    const colorByCell: DominoColorsByCell = new Map();
    getDominoColorStorage(field)!.writeColorRun(colorByCell, [0, 2], [3, HIDDEN_COLOR_FLAG + 4, 3], 3);
    expect(colorIdsOnCurrentDominoes({ [field.id]: field }, { [field.id]: colorByCell })).toEqual([3, 4]);
  });

  it("leaves out colors remembered for dominoes a shrink cut off", () => {
    const colorByCell: DominoColorsByCell = new Map();
    const storage = getDominoColorStorage(field)!;
    storage.writeColorRun(colorByCell, [1, 2], [6], 1);
    // Row 5 is well beyond the field's current three rows.
    storage.writeColorRun(colorByCell, [5, 2], [8], 1);
    expect(colorIdsOnCurrentDominoes({ [field.id]: field }, { [field.id]: colorByCell })).toEqual([6]);
  });

  it("skips colors kept for an element no longer in the build", () => {
    expect(colorIdsOnCurrentDominoes({}, { "DDO-9": colorsOf(5) })).toEqual([]);
  });
});

describe("activeColorIdsForImport", () => {
  it("makes active the colors an imported build uses", () => {
    expect(activeColorIdsForImport({ "DDO-2": colorsOf(9, 2) })).toEqual([2, 9]);
  });

  it("makes every color active when the build uses none", () => {
    expect(activeColorIdsForImport({})).toBe("all");
  });
});

describe("resolveActiveColorIds", () => {
  const inventory = createSeedInventory();

  it("turns every color into the inventory's numbers as they are now", () => {
    const everyNumber = inventory.map((entry) => entry.inventoryNumber).sort((first, second) => first - second);
    expect(resolveActiveColorIds("all", inventory)).toEqual(everyNumber);
  });

  it("leaves Other Dominoes out of every color, since the user doesn't have them", () => {
    const [otherDominoEntry, ...owned] = inventory;
    const withOneInOther = [{ ...otherDominoEntry, inOtherDominoes: true as const }, ...owned];
    expect(resolveActiveColorIds("all", withOneInOther)).not.toContain(otherDominoEntry.inventoryNumber);
    expect(resolveActiveColorIds("all", withOneInOther)).toHaveLength(owned.length);
  });

  it("keeps a list as it is, sorted, even a number no longer in the inventory", () => {
    expect(resolveActiveColorIds([900, 2], inventory)).toEqual([2, 900]);
  });
});

describe("createEmptyBuildModel", () => {
  it("starts a new build with every color active", () => {
    expect(createEmptyBuildModel().activeColorIds).toBe("all");
  });
});
