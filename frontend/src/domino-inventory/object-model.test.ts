import { describe, expect, it } from "vitest";

import {
  createSeedInventory,
  isAlteredDefaultColor,
  newGdcid,
  normalizeGdcid,
  RANDOM_GDCID_LENGTH,
  withDefaultGdcidChecked,
} from "./object-model";

describe("newGdcid", () => {
  it("makes a GDCID in the standard form, different every time", () => {
    // How many GDCIDs to make. Enough that a repeat would very likely show up
    // if the random characters weren't really random.
    const testCount = 200;
    const made = new Set(Array.from({ length: testCount }, () => newGdcid()));
    // A Set keeps only distinct values, so none were lost means none repeated.
    expect(made.size).toBe(testCount);
    for (const gdcid of made) {
      expect(gdcid).toMatch(new RegExp(`^GDC[0-9a-z]{${RANDOM_GDCID_LENGTH}}$`));
      expect(normalizeGdcid(gdcid)).toBe(gdcid);
    }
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

  it("stay with a default color changed only in name, count, shortcut, notes or switch", () => {
    const renamed = { ...red, colorName: "Bright Red", available: 3, shortcut: "Q", notes: "x", active: false };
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
