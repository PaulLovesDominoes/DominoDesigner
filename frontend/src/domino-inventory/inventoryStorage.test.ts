import { describe, expect, it } from "vitest";

import { withoutRetiredInventoryColumns } from "./inventoryStorage";
import { createSeedInventory, type InventoryEntry } from "./object-model";

describe("withoutRetiredInventoryColumns", () => {
  const [red, blue] = createSeedInventory();

  it("drops the active flag an inventory saved before builds had active colors carries", () => {
    // Saved that way, an entry had the flag, set either way.
    const savedBefore = [
      { ...red, active: true },
      { ...blue, active: false },
    ] as unknown as InventoryEntry[];
    const entries = withoutRetiredInventoryColumns(savedBefore);
    expect(entries).toEqual([red, blue]);
    for (const entry of entries) expect(entry).not.toHaveProperty("active");
  });

  it("drops the INV- id an inventory saved before the number alone was the identity carries", () => {
    const savedBefore = [{ ...red, id: `INV-${red.inventoryNumber}` }] as unknown as InventoryEntry[];
    const [entry] = withoutRetiredInventoryColumns(savedBefore);
    expect(entry).toEqual(red);
    expect(entry).not.toHaveProperty("id");
  });

  it("keeps an entry with neither as the very same object", () => {
    expect(withoutRetiredInventoryColumns([red])[0]).toBe(red);
  });
});
