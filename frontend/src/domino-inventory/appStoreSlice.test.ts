import { beforeEach, describe, expect, it } from "vitest";

import { useStore } from "../store";
import type { InventoryEntry } from "./object-model";

/** One inventory entry, plain unless told otherwise. */
function makeInventoryEntry(inventoryNumber: number, fields: Partial<InventoryEntry> = {}): InventoryEntry {
  return {
    inventoryNumber,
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

/** The store's entry with this number. */
const entryNumbered = (inventoryNumber: number) =>
  useStore.getState().inventoryEntries.find((entry) => entry.inventoryNumber === inventoryNumber);

beforeEach(() => {
  useStore
    .getState()
    .replaceInventory(
      [makeInventoryEntry(1), makeInventoryEntry(2, { available: 12 }), makeInventoryEntry(3, { inOtherDominoes: true })],
      4,
    );
});

describe("My Dominoes and Other Dominoes", () => {
  it("moves deleted colors to Other Dominoes, keeping their numbers and counts", () => {
    useStore.getState().moveToOtherDominoes([2]);
    expect(entryNumbered(2)).toMatchObject({ inOtherDominoes: true, available: 12 });
    expect(entryNumbered(1)?.inOtherDominoes).toBeUndefined();
    expect(useStore.getState().nextInventoryNumber).toBe(4);
  });

  it("restores a color with the count it had", () => {
    useStore.getState().moveToOtherDominoes([2]);
    useStore.getState().restoreToMyDominoes([2]);
    expect(entryNumbered(2)?.inOtherDominoes).toBeUndefined();
    expect(entryNumbered(2)?.available).toBe(12);
  });

  it("duplicates each checked color right after itself, with a new number and GDCID, no shortcut and none on hand", () => {
    useStore.getState().replaceInventory(
      [makeInventoryEntry(1, { shortcut: "A", notes: "kept" }), makeInventoryEntry(2, { formFactor: "dd:mini" })],
      4,
    );
    useStore.getState().toggleInventorySelected(1);
    useStore.getState().duplicateInventoryEntries([1, 2]);

    const { inventoryEntries, nextInventoryNumber, inventorySelectedIds } = useStore.getState();
    expect(inventoryEntries.map((entry) => entry.inventoryNumber)).toEqual([1, 4, 2, 5]);
    const original = inventoryEntries[0];
    const copy = inventoryEntries[1];
    expect(copy).toEqual({ ...original, inventoryNumber: 4, gdcid: copy.gdcid, shortcut: "", available: 0 });
    expect(copy.gdcid).not.toBe(original.gdcid);
    expect(inventoryEntries[3].formFactor).toBe("dd:mini");
    expect(nextInventoryNumber).toBe(6);
    expect(inventorySelectedIds).toEqual({});
  });

  // A stored build names its colors by inventory number, so a number handed
  // out a second time would repaint every domino that held the first color.
  it("never gives a deleted color's number to a new color", () => {
    // 3 is the highest number, and the counter stands just past it.
    useStore.getState().deleteOtherDominoes([3]);
    useStore.getState().addInventoryEntry();
    expect(useStore.getState().inventoryEntries[0].inventoryNumber).toBe(4);

    useStore.getState().duplicateInventoryEntries([1]);
    expect(entryNumbered(5)).toBeDefined();
    expect(useStore.getState().nextInventoryNumber).toBe(6);
  });

  it("never lets an import's colors move the counter back", () => {
    // An import numbers its new colors from the counter it read, so a lower
    // value arriving with them leaves the counter where it was.
    useStore.getState().addInventoryEntries([makeInventoryEntry(4)], 2);
    expect(useStore.getState().nextInventoryNumber).toBe(4);
  });

  it("deletes only the named colors, and only from Other Dominoes", () => {
    useStore.getState().deleteOtherDominoes([1, 3]);
    expect(entryNumbered(3)).toBeUndefined();
    // An owned color can't be deleted this way.
    expect(entryNumbered(1)).toBeDefined();
    expect(entryNumbered(2)).toBeDefined();
  });
});
