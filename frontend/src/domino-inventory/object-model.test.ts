import { describe, expect, it } from "vitest";

import {
  colorableInventoryEntries,
  createSeedInventory,
  inactiveColorableInventoryEntries,
  isAlteredDefaultColor,
  newGdcid,
  normalizeGdcid,
  RANDOM_GDCID_LENGTH,
  withDefaultGdcidChecked,
} from "./object-model";
import { RANDOM_ID_ALPHABET } from "../utils/randomId";

describe("newGdcid", () => {
  it("makes a GDCID in the standard form, different every time", () => {
    // How many GDCIDs to make. Enough that a repeat would very likely show up
    // if the random characters weren't really random.
    const testCount = 200;
    const made = new Set(Array.from({ length: testCount }, () => newGdcid()));
    // A Set keeps only distinct values, so none were lost means none repeated.
    expect(made.size).toBe(testCount);
    for (const gdcid of made) {
      expect(gdcid).toMatch(new RegExp(`^GDC[${RANDOM_ID_ALPHABET}]{${RANDOM_GDCID_LENGTH}}$`));
      expect(normalizeGdcid(gdcid)).toBe(gdcid);
    }
  });
});

describe("which colors an element can use", () => {
  const inventory = createSeedInventory();
  // The first default color's size, and every default color in it.
  const formFactor = inventory[0].formFactor;
  const sameSize = inventory.filter((entry) => entry.formFactor === formFactor);
  // A build that has made its first two colors of that size active, plus a
  // number for a color no longer in the inventory.
  const deletedColorNumber = Math.max(...inventory.map((entry) => entry.inventoryNumber)) + 1;
  const activeColorIds = [sameSize[0].inventoryNumber, sameSize[1].inventoryNumber, deletedColorNumber];

  it("are the build's active colors in the element's size", () => {
    expect(colorableInventoryEntries(inventory, formFactor, activeColorIds)).toEqual(sameSize.slice(0, 2));
  });

  it("leave the rest of that size as the inactive ones", () => {
    expect(inactiveColorableInventoryEntries(inventory, formFactor, activeColorIds)).toEqual(sameSize.slice(2));
  });

  it("are none at all when the build has no active colors", () => {
    expect(colorableInventoryEntries(inventory, formFactor, [])).toEqual([]);
    expect(inactiveColorableInventoryEntries(inventory, formFactor, [])).toEqual(sameSize);
  });
});

describe("normalizeGdcid", () => {
  it("puts GDC in capitals and the rest in lower case", () => {
    expect(normalizeGdcid("  gdcAbC12 ")).toBe("GDCabc12");
  });

  it("refuses anything else", () => {
    expect(normalizeGdcid("ABC123")).toBeNull();
    expect(normalizeGdcid("GDC")).toBeNull();
    expect(normalizeGdcid("GDC-12")).toBeNull();
    expect(normalizeGdcid(`GDC${"a".repeat(60)}`)).toBeNull();
  });
});

describe("the default colors' GDCIDs", () => {
  const red = createSeedInventory().find((entry) => entry.colorName === "Red")!;

  it("are fixed", () => {
    expect(createSeedInventory().map((entry) => entry.gdcid)).toEqual(
      createSeedInventory().map((entry) => entry.gdcid),
    );
    expect(red.gdcid).toBe("GDC2");
  });

  it("stay with a default color changed only in name, count, shortcut or notes", () => {
    const renamed = { ...red, colorName: "Bright Red", available: 3, shortcut: "Q", notes: "x" };
    expect(isAlteredDefaultColor(renamed)).toBe(false);
    expect(withDefaultGdcidChecked(renamed).gdcid).toBe("GDC2");
  });

  it.each([
    ["color", { color: "#e80001" }],
    ["size", { formFactor: "dd:mini" as const }],
    ["material", { material: "dd:wood" as const }],
    ["finish", { finish: "dd:metallic" as const }],
    ["brand", { brand: "dd:h5" as const }],
  ])("are replaced when the %s changes", (_label, change) => {
    const changed = { ...red, ...change };
    expect(isAlteredDefaultColor(changed)).toBe(true);
    const checked = withDefaultGdcidChecked(changed);
    expect(checked.gdcid).not.toBe("GDC2");
    expect(checked).toMatchObject(change);
  });

  it("leave other GDCIDs alone", () => {
    const own = { ...red, gdcid: "GDCmine", color: "#000000" };
    expect(withDefaultGdcidChecked(own)).toBe(own);
  });
});
