import { describe, expect, it } from "vitest";

import {
  numberingSteps,
  placeAxisLabels,
  type AxisLabelSettings,
  type AxisPlace,
} from "./axisLabels";

/** `count` columns side by side, each `widthMm` wide, in `rows` rows. */
function gridPlaces(count: number, widthMm: number, rows = 1): AxisPlace[] {
  const places: AxisPlace[] = [];
  for (let row = 0; row < rows; row++) {
    for (let index = 0; index < count; index++) {
      places.push({ index, startMm: index * widthMm, endMm: (index + 1) * widthMm, order: row });
    }
  }
  return places;
}

/** Numbers 2mm long with 1mm between, divisions every 10 from column 0. */
function settings(count: number, widthMm: number): AxisLabelSettings {
  return {
    pageStart: 0,
    isDivision: (index) => index % 10 === 0,
    steps: numberingSteps(10),
    labelLengthMm: () => 2,
    gapMm: 1,
    minMm: 0,
    maxMm: count * widthMm,
  };
}

/** The printed numbers, counted from 1. */
const printed = (labels: Array<{ index: number }>) => labels.map((label) => label.index + 1);

describe("the steps numbers are counted in", () => {
  it("halve while they halve evenly, then go to every one", () => {
    expect(numberingSteps(10)).toEqual([5, 1]);
    expect(numberingSteps(20)).toEqual([10, 5, 1]);
    expect(numberingSteps(8)).toEqual([4, 2, 1]);
    expect(numberingSteps(7)).toEqual([1]);
    expect(numberingSteps(1)).toEqual([1]);
  });
});

describe("placing row and column numbers", () => {
  it("numbers every column when there is room", () => {
    const labels = placeAxisLabels(gridPlaces(30, 4, 3), settings(30, 4));
    expect(printed(labels)).toEqual([...Array(30).keys()].map((index) => index + 1));
  });

  it("numbers a major division before a minor one right beside it", () => {
    // Like a fall wall's: a thin rule at column 10, and a join at column 11
    // right beside it. 2mm columns are too narrow for both numbers.
    const labels = placeAxisLabels(gridPlaces(20, 2), {
      ...settings(20, 2),
      isDivision: (index) => index === 10 || index === 11,
      isMajorDivision: (index) => index === 11,
    });
    expect(printed(labels)).toContain(12);
    expect(printed(labels)).not.toContain(11);
  });

  it("prints a level whole or not at all, so the numbering stays regular", () => {
    // 2.9mm columns: every 5th fits, every column does not.
    const labels = placeAxisLabels(gridPlaces(77, 2.9), settings(77, 2.9));
    expect(printed(labels)).toEqual([1, 6, 11, 16, 21, 26, 31, 36, 41, 46, 51, 56, 61, 66, 71, 76]);
  });

  it("keeps only the divisions when even the 5s don't fit", () => {
    const labels = placeAxisLabels(gridPlaces(40, 0.5), settings(40, 0.5));
    expect(printed(labels)).toEqual([1, 11, 21, 31]);
  });

  it("counts the steps from the latest division", () => {
    // Divisions before columns 1 and 8 (indices 0 and 7), in columns too
    // narrow to number every one.
    const labels = placeAxisLabels(gridPlaces(20, 1.6), {
      ...settings(20, 1.6),
      isDivision: (index) => index === 7,
    });
    expect(printed(labels)).toEqual([1, 6, 8, 13, 18]);
  });

  it("numbers the page's first column, ahead of a division it would crowd", () => {
    // A page starting at index 9, one column before the division at 10.
    const places = gridPlaces(30, 1.6).filter((place) => place.index >= 9);
    const labels = placeAxisLabels(places, { ...settings(30, 1.6), pageStart: 9, minMm: 9 * 1.6 });
    expect(printed(labels)[0]).toBe(10);
    expect(printed(labels)).not.toContain(11);
    expect(printed(labels)).toContain(21);
  });

  it("merges places with the same number that mostly overlap or would crowd, but keeps ones far apart", () => {
    const places: AxisPlace[] = [
      // Column 0 in two places 4mm apart, mostly overlapping: one number.
      { index: 0, startMm: 0, endMm: 10, order: 0 },
      { index: 0, startMm: 4, endMm: 14, order: 1 },
      // Column 1 in two places 8mm apart: two numbers.
      { index: 1, startMm: 16, endMm: 26, order: 0 },
      { index: 1, startMm: 24, endMm: 34, order: 1 },
    ];
    const labels = placeAxisLabels(places, { ...settings(2, 10), maxMm: 40 });
    expect(printed(labels)).toEqual([1, 2, 2]);
    expect(labels[0].centerMm).toBeCloseTo(7, 6);
  });

  it("numbers only the first of each column's places once any column's two numbers would crowd", () => {
    // Like a heck wall: each column's even-row place (order 1) half a place
    // left of its odd-row one (order 0). Columns 1 and 2 have room for two
    // numbers; column 3's, 2.5mm apart, don't.
    const places: AxisPlace[] = [
      { index: 0, startMm: 0, endMm: 8, order: 0 },
      { index: 1, startMm: 10, endMm: 18, order: 1 },
      { index: 1, startMm: 14, endMm: 22, order: 0 },
      { index: 2, startMm: 20, endMm: 28, order: 1 },
      { index: 2, startMm: 24, endMm: 32, order: 0 },
      { index: 3, startMm: 30, endMm: 33, order: 1 },
      { index: 3, startMm: 32.5, endMm: 35.5, order: 0 },
    ];
    const labels = placeAxisLabels(places, { ...settings(4, 10), maxMm: 40 });
    expect(printed(labels)).toEqual([1, 2, 3, 4]);
    // Each over the left one of its pair.
    expect(labels[1].centerMm).toBeCloseTo(14, 6);
    expect(labels[2].centerMm).toBeCloseTo(24, 6);
    expect(labels[3].centerMm).toBeCloseTo(31.5, 6);
  });

  it("lets two numbers sharing a place stand together, the earlier row's first", () => {
    // Columns 3 and 4 over nearly the same dominoes, with no room for both.
    // Column 4's row comes first, so it is kept, and the rest of the level
    // still prints.
    const places: AxisPlace[] = [
      { index: 0, startMm: 0, endMm: 10, order: 0 },
      { index: 3, startMm: 30, endMm: 40, order: 1 },
      { index: 4, startMm: 31, endMm: 41, order: 0 },
    ];
    const labels = placeAxisLabels(places, { ...settings(5, 10), maxMm: 50 });
    expect(printed(labels)).toEqual([1, 5]);
  });

  it("moves a number inward rather than past either end", () => {
    const labels = placeAxisLabels([{ index: 0, startMm: 0, endMm: 1, order: 0 }], {
      ...settings(1, 1),
      labelLengthMm: () => 3,
      maxMm: 10,
    });
    expect(labels[0].centerMm).toBeCloseTo(1.5, 6);
  });
});
