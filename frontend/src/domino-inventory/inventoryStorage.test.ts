import { describe, expect, it } from "vitest";

import { withoutActiveFlag } from "./inventoryStorage";
import { createSeedInventory, type InventoryEntry } from "./object-model";

describe("withoutActiveFlag", () => {
  const [red, blue] = createSeedInventory();

  it("drops the active flag an inventory saved before builds had active colors carries", () => {
    // Saved that way, an entry had the flag, set either way.
    const savedBefore = [
      { ...red, active: true },
      { ...blue, active: false },
    ] as unknown as InventoryEntry[];
    const entries = withoutActiveFlag(savedBefore);
    expect(entries).toEqual([red, blue]);
    for (const entry of entries) expect(entry).not.toHaveProperty("active");
  });

  it("keeps an entry with no flag as the very same object", () => {
    expect(withoutActiveFlag([red])[0]).toBe(red);
  });
});
