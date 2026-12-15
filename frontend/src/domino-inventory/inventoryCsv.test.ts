import { describe, expect, it } from "vitest";

import { encodeInventoryCsv, parseInventoryCsv } from "./inventoryCsv";
import { createSeedInventory, nextInventoryNumberFor } from "./object-model";

const defaults = createSeedInventory();
const next = nextInventoryNumberFor(defaults);

/** Reads CSV text against the default inventory. */
const parse = (text: string) => parseInventoryCsv(text, defaults, next);

describe("the inventory CSV and active colors", () => {
  it("has no active column, since each build keeps its own active colors", () => {
    const header = encodeInventoryCsv(defaults).split(/\r?\n/)[0];
    expect(header).not.toMatch(/active/);
  });

  it("reads a file written with an active column without a complaint", () => {
    const result = parse("active,color name,available,color\nno,Sky,5,#88ccff\nmaybe,Sea,5,#0000ff\n");
    expect(result.entries.map((entry) => entry.colorName)).toEqual(["Sky", "Sea"]);
    expect(result.entries[0]).not.toHaveProperty("active");
    expect(result.repairs).toEqual([]);
  });
});

describe("the inventory CSV's id column", () => {
  it("is written as each color's bare inventory number", () => {
    const [headerLine, firstRowLine] = encodeInventoryCsv(defaults).split(/\r?\n/);
    expect(headerLine).toMatch(/^﻿?id,/);
    expect(firstRowLine.split(",")[0]).toBe(String(defaults[0].inventoryNumber));
  });

  it("keeps every color's number when a downloaded file is uploaded again", () => {
    const result = parse(encodeInventoryCsv(defaults));
    expect(result.entries.map((entry) => entry.inventoryNumber)).toEqual(defaults.map((entry) => entry.inventoryNumber));
    expect(result.preservedCount).toBe(defaults.length);
  });

  it("still reads the INV- form older files were written with", () => {
    const result = parse("id,color name,available\nINV-40,Sky,5\n");
    expect(result.entries[0].inventoryNumber).toBe(40);
    expect(result.repairs).toEqual([]);
  });
});

describe("the inventory CSV's GDCID column", () => {
  it("is written, and read back unchanged", () => {
    const text = encodeInventoryCsv(defaults);
    expect(text.split(/\r?\n/)[0]).toMatch(/^﻿?id,gdcid,/);
    const result = parse(text);
    expect(result.entries.map((entry) => entry.gdcid)).toEqual(defaults.map((entry) => entry.gdcid));
    expect(result.repairs).toEqual([]);
  });

  it("is optional: a row without one is given a new one, quietly", () => {
    const result = parse("color name,available,color\nSky,5,#88ccff\n");
    expect(result.entries[0].gdcid).toMatch(/^GDC[0-9a-z]+$/);
    expect(result.repairs).toEqual([]);
  });

  it("is read ignoring case", () => {
    const result = parse("gdcid,color name,available\ngdcABC9,Sky,5\n");
    expect(result.entries[0].gdcid).toBe("GDCabc9");
  });

  it("replaces one that isn't a GDCID, and says so", () => {
    const result = parse("gdcid,color name,available\nXYZ,Sky,5\n");
    expect(result.entries[0].gdcid).toMatch(/^GDC[0-9a-z]+$/);
    expect(result.repairs[0].message).toMatch(/doesn't start with GDC/);
  });

  it("keeps the first of two rows sharing one, and replaces the second", () => {
    const result = parse("gdcid,color name,available\nGDCsame,Sky,5\nGDCsame,Sea,5\n");
    expect(result.entries[0].gdcid).toBe("GDCsame");
    expect(result.entries[1].gdcid).not.toBe("GDCsame");
    expect(result.repairs).toEqual([
      { row: 3, message: expect.stringMatching(/already used by an earlier row/) },
    ]);
  });

  it("replaces a default color's GDCID on a row that no longer matches it", () => {
    const result = parse("gdcid,color name,available,color\nGDC2,Red,5,#123456\n");
    expect(result.entries[0].gdcid).not.toBe("GDC2");
    expect(result.repairs[0].message).toMatch(/belongs to a default color/);
  });

  it("keeps a default color's GDCID on a row that still matches it", () => {
    const result = parse("gdcid,color name,available,color\nGDC2,My Red,5,#e80000\n");
    expect(result.entries[0].gdcid).toBe("GDC2");
  });

  it("carries an existing color's number to the row with its GDCID, whatever else changed", () => {
    // No id column, and the name and color both differ from Red's — only the
    // GDCID says this row is Red.
    const result = parse("gdcid,color name,available,color\nGDC2,Scarlet,5,#ff2200\n");
    const red = defaults.find((entry) => entry.gdcid === "GDC2")!;
    expect(result.entries[0].inventoryNumber).toBe(red.inventoryNumber);
  });
});
