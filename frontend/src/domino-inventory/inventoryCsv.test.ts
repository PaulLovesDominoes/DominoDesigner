import { describe, expect, it } from "vitest";

import { encodeInventoryCsv, parseInventoryCsv } from "./inventoryCsv";
import {
  NEW_ENTRY_COLOR,
  createSeedInventory,
  nextInventoryNumberFor,
  ownedInventoryEntries,
  type InventoryEntry,
} from "./object-model";

const defaults = createSeedInventory();
const next = nextInventoryNumberFor(defaults);

/** A color of the user's own, with every field set to something no default has. */
const sky: InventoryEntry = {
  inventoryNumber: 20,
  gdcid: "GDCsky1",
  colorName: "Sky",
  color: "#88ccff",
  formFactor: "dd:mini",
  material: "dd:other",
  finish: "dd:other",
  brand: "dd:other",
  available: 42,
  shortcut: "S",
  notes: "mine",
};

/** Reads CSV text against the default inventory. */
const parse = (text: string) => parseInventoryCsv(text, defaults, next);

describe("the inventory CSV and active colors", () => {
  it("has no active column, since each build keeps its own active colors", () => {
    const header = encodeInventoryCsv(defaults).split(/\r?\n/)[0];
    expect(header).not.toMatch(/active/);
  });

  it("reads a file written with an active column without a complaint", () => {
    const result = parse("active,color name,available,color\nno,Sky,5,#88ccff\nmaybe,Sea,5,#0000ff\n");
    // The default colors the file leaves out follow, in Other Dominoes.
    expect(ownedInventoryEntries(result.entries).map((entry) => entry.colorName)).toEqual(["Sky", "Sea"]);
    expect(result.entries[0]).not.toHaveProperty("active");
    expect(result.repairs).toEqual([]);
  });
});

describe("the inventory CSV's color column", () => {
  it("is read under each of its other names", () => {
    for (const heading of ["color", "Color Value", "RGB Color", "rgb", "HEX"]) {
      const result = parse(`color name,available,${heading}\nSky,5,#88ccff\n`);
      expect(result.entries[0].color).toBe("#88ccff");
    }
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
    const blue = defaults.find((entry) => entry.colorName === "Blue")!;
    const result = parse(`id,color name,available\nINV-${blue.inventoryNumber},Blue,5\n`);
    expect(result.entries[0].inventoryNumber).toBe(blue.inventoryNumber);
    expect(result.repairs).toEqual([]);
  });

  it("keeps an id whose color was renamed, or recolored, but not both", () => {
    const red = defaults.find((entry) => entry.colorName === "Red")!;
    const renamed = parse(`id,color name,available,color\n${red.inventoryNumber},Scarlet,5,${red.color}\n`);
    expect(renamed.entries[0].inventoryNumber).toBe(red.inventoryNumber);
    const recolored = parse(`id,color name,available,color\n${red.inventoryNumber},Red,5,#ff2200\n`);
    expect(recolored.entries[0].inventoryNumber).toBe(red.inventoryNumber);
  });

  it("doesn't trust an id that belongs to a different color, and says so", () => {
    const red = defaults.find((entry) => entry.colorName === "Red")!;
    const result = parse(`id,color name,available,color\n${red.inventoryNumber},Sky,5,#88ccff\n`);
    expect(result.entries[0].inventoryNumber).not.toBe(red.inventoryNumber);
    expect(result.repairs[0].message).toMatch(/belongs to a different color/);
  });

  it("doesn't trust an id of a different size, and says so", () => {
    // The name and color passes keep to the size rule too, so the Mini row
    // comes in as a new color rather than taking Pro Red's number.
    const red = defaults.find((entry) => entry.colorName === "Red")!;
    const result = parse(`id,color name,available,color,size\n${red.inventoryNumber},Red,5,${red.color},Mini\n`);
    expect(result.repairs[0].message).toMatch(/is a Pro color \(“Red”\) and this row is Mini/);
    expect(result.entries[0].inventoryNumber).not.toBe(red.inventoryNumber);
  });

  it("keeps an id whose color was renamed and its shade adjusted only slightly", () => {
    const red = defaults.find((entry) => entry.colorName === "Red")!;
    const nearShade = parse(`id,color name,available,color\n${red.inventoryNumber},Scarlet,5,#e80505\n`);
    expect(nearShade.entries[0].inventoryNumber).toBe(red.inventoryNumber);
    const farShade = parse(`id,color name,available,color\n${red.inventoryNumber},Scarlet,5,#0000ff\n`);
    expect(farShade.entries[0].inventoryNumber).not.toBe(red.inventoryNumber);
  });

  it("numbers a new color past every number ever given, not just those still in the inventory", () => {
    // The counter stands above every entry once the highest-numbered color has
    // been deleted for good; that number must never come back.
    const counterAboveEveryEntry = next + 10;
    const result = parseInventoryCsv("color name,available,color\nSky,5,#88ccff\n", defaults, counterAboveEveryEntry);
    expect(result.entries[0].inventoryNumber).toBe(counterAboveEveryEntry);
    expect(result.nextInventoryNumber).toBe(counterAboveEveryEntry + 1);
  });

  it("doesn't trust an id that names no color in the inventory, and says so", () => {
    const result = parse("id,color name,available\n900,Sky,5\n");
    expect(result.entries[0].inventoryNumber).not.toBe(900);
    expect(result.repairs[0].message).toMatch(/is not a color in your inventory/);
  });
});

describe("Other Dominoes and the inventory CSV", () => {
  const [black, white, red] = defaults;

  it("moves every color the file leaves out to Other Dominoes, keeping its count", () => {
    // Only White is in the file.
    const result = parseInventoryCsv(
      `id,color name,available,color\n${white.inventoryNumber},White,5,${white.color}\n`,
      [black, white, red],
      next,
    );
    const moved = result.entries.filter((entry) => entry.inOtherDominoes);
    expect(moved.map((entry) => entry.inventoryNumber)).toEqual([black.inventoryNumber, red.inventoryNumber]);
    expect(moved[0].available).toBe(black.available);
    expect(result.movedToOtherEntries.map((entry) => entry.inventoryNumber)).toEqual([
      black.inventoryNumber,
      red.inventoryNumber,
    ]);
  });

  it("leaves a color already in Other Dominoes there, without listing it as moved", () => {
    const result = parseInventoryCsv(
      `id,color name,available,color\n${white.inventoryNumber},White,5,${white.color}\n`,
      [{ ...black, inOtherDominoes: true as const }, white],
      next,
    );
    expect(result.entries.find((entry) => entry.inventoryNumber === black.inventoryNumber)?.inOtherDominoes).toBe(true);
    expect(result.movedToOtherEntries).toEqual([]);
  });

  it("brings a color back from Other Dominoes under its number when a row matches it, and lists it", () => {
    const withBlackInOther = [{ ...black, inOtherDominoes: true as const }, white];
    const result = parseInventoryCsv(
      `gdcid,color name,available,color\n${black.gdcid},Black,7,${black.color}\n`,
      withBlackInOther,
      next,
    );
    expect(result.entries[0].inventoryNumber).toBe(black.inventoryNumber);
    expect(result.entries[0].inOtherDominoes).toBeUndefined();
    expect(result.restoredFromOtherEntries.map((entry) => entry.inventoryNumber)).toEqual([black.inventoryNumber]);
  });

  it("are left out of a downloaded file, which lists the colors the user owns", () => {
    const text = encodeInventoryCsv([{ ...black, inOtherDominoes: true }, white]);
    expect(text).not.toMatch(/Black/);
    expect(text).toMatch(/White/);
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

  it("is optional: a row without one is given a new GDCID, quietly", () => {
    const result = parse("color name,available,color\nSky,5,#88ccff\n");
    expect(result.entries[0].gdcid).toMatch(/^GDC[0-9a-z]+$/);
    expect(result.repairs).toEqual([]);
  });

  it("is read ignoring case", () => {
    const result = parse("gdcid,color name,available\ngdcABC9,Sky,5\n");
    expect(result.entries[0].gdcid).toBe("GDCabc9");
  });

  it("gives a new color a new GDCID in place of one that isn't a GDCID, and says so", () => {
    const result = parse("gdcid,color name,available\nXYZ,Sky,5\n");
    expect(result.entries[0].gdcid).toMatch(/^GDC[0-9a-z]+$/);
    expect(result.repairs).toEqual([
      {
        row: 2,
        message:
          `The identifier "XYZ" in this row couldn't be used, because a GDCID is GDC followed by letters ` +
          `and digits. This new color was given a new identifier, ${result.entries[0].gdcid}.`,
      },
    ]);
  });

  it("keeps a matched color's own GDCID in place of one that isn't a GDCID, and says so", () => {
    const blue = defaults.find((entry) => entry.colorName === "Blue")!;
    const result = parse(`id,gdcid,color name,available\n${blue.inventoryNumber},XYZ,Blue,5\n`);
    expect(result.entries[0].gdcid).toBe(blue.gdcid);
    expect(result.repairs).toEqual([
      {
        row: 2,
        message: expect.stringMatching(
          new RegExp(`couldn't be used.*already has its own identifier, ${blue.gdcid}, which was used instead`),
        ),
      },
    ]);
  });

  it("keeps the first of two rows sharing one, and replaces the second", () => {
    const result = parse("gdcid,color name,available\nGDCsame,Sky,5\nGDCsame,Sea,5\n");
    expect(result.entries[0].gdcid).toBe("GDCsame");
    expect(result.entries[1].gdcid).not.toBe("GDCsame");
    expect(result.repairs).toEqual([
      { row: 3, message: expect.stringMatching(/an earlier row already uses it/) },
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
    // No id column, and the name and color both differ from Sky's — only the
    // GDCID says this row is Sky.
    const result = parseInventoryCsv(
      `gdcid,color name,available,color\n${sky.gdcid},Azure,5,#3366ff\n`,
      [sky],
      next,
    );
    expect(result.entries[0].inventoryNumber).toBe(sky.inventoryNumber);
  });

  it("doesn't match on a default color's GDCID when the row is no longer that default", () => {
    // Crimson claims Red's GDCID, but the upload throws that GDCID away, so it
    // says nothing about which color the row is: it comes in as a new color.
    const red = defaults.find((entry) => entry.gdcid === "GDC2")!;
    const recolored = parse("gdcid,color name,available,color\nGDC2,Crimson,5,#aa0011\n");
    expect(recolored.entries[0].inventoryNumber).not.toBe(red.inventoryNumber);
    const otherSize = parse("gdcid,color name,available,size\nGDC2,Crimson,5,Mini\n");
    expect(otherSize.entries[0].inventoryNumber).not.toBe(red.inventoryNumber);
  });
});

describe("blank cells on a matched row keep the existing color's values", () => {
  it("keeps everything a file of GDCIDs, names and counts leaves out", () => {
    const result = parseInventoryCsv(`gdcid,color name,available\n${sky.gdcid},Sky,9\n`, [sky], next);
    expect(result.entries[0]).toEqual({ ...sky, available: 9 });
    expect(result.repairs).toEqual([]);
    expect(result.defaultedColorCount).toBe(0);
  });

  it("keeps the existing GDCID on a row matched by name that has none", () => {
    const result = parseInventoryCsv("color name,available\nSky,9\n", [sky], next);
    expect(result.entries[0].gdcid).toBe(sky.gdcid);
  });

  it("keeps the existing GDCID when the row's own is a changed default's, or a duplicate", () => {
    const changedDefault = parseInventoryCsv("gdcid,color name,available,color\nGDC2,Sky,9,#123456\n", [sky], next);
    expect(changedDefault.entries[0].gdcid).toBe(sky.gdcid);
    expect(changedDefault.repairs[0].message).toMatch(/GDC2 in this row couldn't be used, because it belongs to a default color/);
    expect(changedDefault.repairs[0].message).toContain(
      `The inventory color this row matched, id ${sky.inventoryNumber} (“Sky”), already has its own identifier, ` +
        `${sky.gdcid}, which was used instead.`,
    );

    const duplicate = parseInventoryCsv("gdcid,color name,available\nGDCdup,Sea,1\nGDCdup,Sky,9\n", [sky], next);
    expect(duplicate.entries[1].gdcid).toBe(sky.gdcid);
    expect(duplicate.repairs[0].message).toMatch(/GDCdup in this row couldn't be used, because an earlier row already uses it/);
    expect(duplicate.repairs[0].message).toMatch(/already has its own identifier, GDC\w+, which was used instead/);
  });

  it("keeps the count for a blank cell, and takes a written 0", () => {
    const blank = parseInventoryCsv("color name,available\nSky,\n", [sky], next);
    expect(blank.entries[0].available).toBe(sky.available);
    const zero = parseInventoryCsv("color name,available\nSky,0\n", [sky], next);
    expect(zero.entries[0].available).toBe(0);
  });

  it("gives a new color the upload's defaults, and counts it as gray", () => {
    const result = parseInventoryCsv("color name,available\nSky,9\nSea,3\n", [sky], next);
    const sea = result.entries[1];
    expect(sea.color).toBe(NEW_ENTRY_COLOR);
    expect(sea.formFactor).toBe("dd:pro");
    expect(sea.material).toBe("dd:plastic");
    expect(sea.available).toBe(3);
    // Sky matched, so it kept its color and isn't counted.
    expect(result.defaultedColorCount).toBe(1);
  });

  it("lets a value written in the file win", () => {
    const result = parseInventoryCsv("color name,available,color,notes\nSky,9,#0000ff,changed\n", [sky], next);
    expect(result.entries[0].color).toBe("#0000ff");
    expect(result.entries[0].notes).toBe("changed");
  });

  it("keeps the existing value for one that can't be used, and says so", () => {
    const matched = parseInventoryCsv("color name,available,size,color\nSky,9,Mega,zz\n", [sky], next);
    expect(matched.entries[0].formFactor).toBe(sky.formFactor);
    expect(matched.entries[0].color).toBe(sky.color);
    expect(matched.repairs.map((repair) => repair.message)).toEqual([
      expect.stringMatching(/is not a color, kept the existing value/),
      expect.stringMatching(/size "Mega" is not known, kept the existing value/),
    ]);
    const newColor = parseInventoryCsv("color name,available,size\nSea,9,Mega\n", [sky], next);
    expect(newColor.repairs[0].message).toMatch(/size "Mega" is not known, used Pro/);
  });

  it("lets a written shortcut win over one carried over", () => {
    const result = parseInventoryCsv("color name,available,shortcut\nSea,1,S\nSky,9,\n", [sky], next);
    expect(result.entries[0].shortcut).toBe("S");
    expect(result.entries[1].shortcut).not.toBe("S");
    expect(result.repairs[0].message).toMatch(/its existing shortcut "S" is already used/);
  });
});

describe("an upload with no ids to match by", () => {
  it("is flagged when it has only names and counts", () => {
    expect(parse("color name,available\nRed,5\n").matchedWithoutIds).toBe(true);
  });

  it("isn't flagged when it gives an id or a GDCID it keeps", () => {
    const red = defaults.find((entry) => entry.colorName === "Red")!;
    expect(parse(`id,color name,available\n${red.inventoryNumber},Red,5\n`).matchedWithoutIds).toBe(false);
    expect(parse("gdcid,color name,available\nGDC2,Red,5\n").matchedWithoutIds).toBe(false);
  });

  it("isn't flagged over an empty inventory, where there is nothing to lose", () => {
    expect(parseInventoryCsv("color name,available\nRed,5\n", [], 1).matchedWithoutIds).toBe(false);
  });

  it("is flagged when the id and GDCID columns are there but blank", () => {
    expect(parse("id,gdcid,color name,available\n,,Red,5\n").matchedWithoutIds).toBe(true);
  });

  it("is flagged when its only GDCIDs are default ones on changed colors", () => {
    expect(parse("gdcid,color name,available,color\nGDC2,Crimson,5,#123456\n").matchedWithoutIds).toBe(true);
  });
});

describe("an upload never moves a color's number to another size", () => {
  const red = defaults.find((entry) => entry.colorName === "Red")!;
  const redMini: InventoryEntry = { ...red, inventoryNumber: 40, gdcid: "GDCredmini", formFactor: "dd:mini" };

  it("in the name, RGB or GDCID passes", () => {
    const byName = parse("color name,available,size\nRed,5,Mini\n");
    expect(byName.entries[0].inventoryNumber).not.toBe(red.inventoryNumber);
    const byColor = parse(`color name,available,color,size\nCrimson,5,${red.color},Mini\n`);
    expect(byColor.entries[0].inventoryNumber).not.toBe(red.inventoryNumber);
    const byGdcid = parse(`gdcid,color name,available,size\n${red.gdcid},Red,5,Mini\n`);
    expect(byGdcid.entries[0].inventoryNumber).not.toBe(red.inventoryNumber);
  });

  it("keeps two Reds of different sizes on their own numbers", () => {
    // Both rows claim Red's GDCID, the Mini one first.
    const result = parseInventoryCsv(
      `gdcid,color name,available,size\n${red.gdcid},Red,5,Mini\n${red.gdcid},Red,7,Pro\n`,
      [red, redMini],
      next,
    );
    expect(result.entries[0].inventoryNumber).toBe(redMini.inventoryNumber);
    expect(result.entries[1].inventoryNumber).toBe(red.inventoryNumber);
  });

  it("matches a row with no size by name, and keeps the existing size", () => {
    const result = parseInventoryCsv("color name,available\nRed,5\n", [redMini], next);
    expect(result.entries[0].inventoryNumber).toBe(redMini.inventoryNumber);
    expect(result.entries[0].formFactor).toBe("dd:mini");
  });

  it("matches by RGB only when it is exact", () => {
    const result = parseInventoryCsv("color name,available,color\nPale Sky,5,#89ccff\n", [sky], next);
    expect(result.entries[0].inventoryNumber).not.toBe(sky.inventoryNumber);
  });
});
