import { describe, expect, it } from "vitest";

import {
  clampedOverlap,
  firstIndexOfRow,
  heckWallBuildableHeight,
  heckWallPatternWidth,
  heckWallPitch,
  layoutHeckWall,
  maxRegularCount,
  rowAndPlaceOf,
  widestFittingPattern,
  type HeckWallLayout,
  type HeckWallLayoutDomino,
  type HeckWallLayoutSettings,
} from "./layout";

// Written out here rather than read from the form factor registry, so the
// layout's tests stay as free of imports as the layout itself.
const PRO = { length: 48, width: 24, thickness: 7.5 };
const MINI = { length: 24, width: 12, thickness: 4 };
const INCH = 25.4;
const TOLERANCE = 1e-6;

/** The user's own wall, in pro: the element's defaults. */
const USERS_WALL: HeckWallLayoutSettings = {
  dominoLength: PRO.length,
  dominoWidth: PRO.width,
  overlap: PRO.thickness,
  boardWidth: 197 * INCH,
  boardHeight: 97 * INCH,
  floorGap: 1.75 * INCH,
  triggerBoardHeight: 5.5 * INCH,
  fitToBoard: true,
  rowCount: 0,
  regularDominoesPerOddRow: 0,
  oddRowEndSupport: false,
};

/** The dominoes of one row, left to right. */
function rowOf(layout: HeckWallLayout, row: number): HeckWallLayoutDomino[] {
  return layout.dominoes.filter((domino) => domino.row === row);
}

/** How far two dominoes' spans across the face overlap; negative for a gap. */
function overlapAcross(a: HeckWallLayoutDomino, b: HeckWallLayoutDomino, length: number): number {
  return length - Math.abs(a.u - b.u);
}

describe("heck wall spacing", () => {
  it("puts pro regular dominoes a pitch apart with the gap between them", () => {
    expect(heckWallPitch(PRO.length, PRO.thickness)).toBe(81);
    const layout = layoutHeckWall(USERS_WALL);
    const bottomRow = rowOf(layout, 0);
    // The gap between neighbours is a length less two overlaps.
    expect(bottomRow[1].u - bottomRow[0].u - PRO.length).toBeCloseTo(PRO.length - 2 * PRO.thickness);
  });

  it("overhangs the even rows' first domino past the odd rows by the overlap", () => {
    const layout = layoutHeckWall(USERS_WALL);
    const oddRowFirst = rowOf(layout, 0)[0];
    const evenRowFirst = rowOf(layout, 1)[0];
    expect(oddRowFirst.u - evenRowFirst.u).toBeCloseTo(PRO.thickness);
  });

  it("keeps the overlap between none and half a length", () => {
    expect(clampedOverlap(-3, PRO.length)).toBe(0);
    expect(clampedOverlap(30, PRO.length)).toBe(PRO.length / 2);
    expect(clampedOverlap(PRO.thickness, PRO.length)).toBe(PRO.thickness);
  });
});

describe("fitting a heck wall to its board", () => {
  it("alternates the two endings as the board widens by half a pitch", () => {
    const halfPitch = heckWallPitch(PRO.length, PRO.thickness) / 2;
    // The narrowest pattern is Option 2 with one regular domino; each half
    // pitch wider gains the other ending, and every second one a domino.
    const narrowest = heckWallPatternWidth(PRO.length, PRO.thickness, 1, true);
    const expected = [
      { regularCount: 1, oddRowEndSupport: true },
      { regularCount: 2, oddRowEndSupport: false },
      { regularCount: 2, oddRowEndSupport: true },
      { regularCount: 3, oddRowEndSupport: false },
      { regularCount: 3, oddRowEndSupport: true },
    ];
    expected.forEach((pattern, step) => {
      const boardWidth = narrowest + step * halfPitch;
      expect(widestFittingPattern(PRO.length, PRO.thickness, boardWidth)).toEqual(pattern);
      // A hair narrower falls back to the step before.
      if (step > 0) {
        expect(widestFittingPattern(PRO.length, PRO.thickness, boardWidth - 0.01)).toEqual(
          expected[step - 1],
        );
      }
    });
  });

  it("fits nothing on a board narrower than the narrowest pattern", () => {
    const narrowest = heckWallPatternWidth(PRO.length, PRO.thickness, 1, true);
    expect(widestFittingPattern(PRO.length, PRO.thickness, narrowest - 0.01).regularCount).toBe(0);
    const layout = layoutHeckWall({ ...USERS_WALL, boardWidth: narrowest - 0.01 });
    expect(layout.dominoCount).toBe(0);
    expect(layout.rowCount).toBe(0);
  });

  it("gives the user's wall 98 rows of 62", () => {
    const layout = layoutHeckWall(USERS_WALL);
    expect(layout.buildableHeight).toBeCloseTo(2368.55);
    expect(layout.rowCount).toBe(98);
    expect(layout.regularDominoesPerOddRow).toBe(61);
    expect(layout.oddRowEndSupport).toBe(true);
    expect(layout.dominoesPerOddRow).toBe(62);
    expect(layout.dominoesPerEvenRow).toBe(62);
    expect(layout.dominoCount).toBe(6076);
    // Option 1 with one more regular domino misses by a fifth of a millimeter.
    expect(heckWallPatternWidth(PRO.length, PRO.thickness, 62, false) - USERS_WALL.boardWidth).toBeCloseTo(0.2);
  });

  it("measures the buildable height from the trigger board to the board's top", () => {
    expect(heckWallBuildableHeight(97 * INCH, 1.75 * INCH, 5.5 * INCH)).toBeCloseTo(93.25 * INCH);
    expect(heckWallBuildableHeight(100, 0, 200)).toBe(0);
  });
});

describe("heck wall rows", () => {
  for (const oddRowEndSupport of [false, true]) {
    const settings: HeckWallLayoutSettings = {
      ...USERS_WALL,
      fitToBoard: false,
      rowCount: 6,
      regularDominoesPerOddRow: 5,
      oddRowEndSupport,
    };
    const layout = layoutHeckWall(settings);
    const ending = oddRowEndSupport ? "Option 2" : "Option 1";

    it(`counts each row's dominoes (${ending})`, () => {
      expect(rowOf(layout, 0)).toHaveLength(oddRowEndSupport ? 6 : 5);
      expect(rowOf(layout, 1)).toHaveLength(6);
      expect(layout.dominoCount).toBe(3 * rowOf(layout, 0).length + 3 * rowOf(layout, 1).length);
    });

    it(`never overlaps two dominoes in a row (${ending})`, () => {
      for (let row = 0; row < layout.rowCount; row++) {
        const dominoes = rowOf(layout, row);
        for (let place = 1; place < dominoes.length; place++) {
          expect(dominoes[place].u - dominoes[place - 1].u).toBeGreaterThanOrEqual(PRO.length - TOLERANCE);
        }
      }
    });

    it(`rests every domino above the bottom row on the row below (${ending})`, () => {
      for (let row = 1; row < layout.rowCount; row++) {
        const below = rowOf(layout, row - 1);
        const dominoes = rowOf(layout, row);
        dominoes.forEach((domino, place) => {
          // The dominoes below it that it rests on by at least the overlap.
          const supports = below.filter(
            (under) => overlapAcross(domino, under, PRO.length) >= PRO.thickness - TOLERANCE,
          );
          // An end domino may rest on only one; every other on two.
          const isEnd = place === 0 || place === dominoes.length - 1;
          expect(supports.length).toBeGreaterThanOrEqual(isEnd ? 1 : 2);
        });
      }
    });

    it(`centers the pattern across the board (${ending})`, () => {
      const leftmost = Math.min(...layout.dominoes.map((domino) => domino.u)) - PRO.length / 2;
      const rightmost = Math.max(...layout.dominoes.map((domino) => domino.u)) + PRO.length / 2;
      expect(leftmost).toBeCloseTo(layout.patternLeft);
      expect(rightmost - leftmost).toBeCloseTo(layout.patternWidth);
      expect(settings.boardWidth - rightmost).toBeCloseTo(leftmost);
    });
  }

  it("stands the bottom row on the trigger board and keeps the top row on the board", () => {
    const layout = layoutHeckWall(USERS_WALL);
    const bottom = rowOf(layout, 0)[0];
    expect(bottom.v - PRO.width / 2).toBeCloseTo(USERS_WALL.triggerBoardHeight);
    const top = rowOf(layout, layout.rowCount - 1)[0];
    expect(top.v + PRO.width / 2).toBeLessThanOrEqual(USERS_WALL.floorGap + USERS_WALL.boardHeight);
    // Rows touch.
    expect(rowOf(layout, 1)[0].v - bottom.v).toBeCloseTo(PRO.width);
  });
});

describe("heck wall counts asked for by hand", () => {
  it("caps rows and dominoes at what fits", () => {
    const layout = layoutHeckWall({
      ...USERS_WALL,
      fitToBoard: false,
      rowCount: 500,
      regularDominoesPerOddRow: 500,
      oddRowEndSupport: false,
    });
    expect(layout.rowCount).toBe(98);
    expect(layout.regularDominoesPerOddRow).toBe(
      maxRegularCount(PRO.length, PRO.thickness, USERS_WALL.boardWidth, false),
    );
    expect(layout.patternWidth).toBeLessThanOrEqual(USERS_WALL.boardWidth);
  });

  it("refuses Option 1 with a single regular domino, whose ends would collide", () => {
    const layout = layoutHeckWall({
      ...USERS_WALL,
      fitToBoard: false,
      rowCount: 4,
      regularDominoesPerOddRow: 1,
      oddRowEndSupport: false,
    });
    expect(layout.dominoCount).toBe(0);
  });

  it("scales with another form factor", () => {
    const layout = layoutHeckWall({
      ...USERS_WALL,
      dominoLength: MINI.length,
      dominoWidth: MINI.width,
      overlap: MINI.thickness,
      fitToBoard: false,
      rowCount: 3,
      regularDominoesPerOddRow: 4,
      oddRowEndSupport: true,
    });
    expect(layout.dominoesPerOddRow).toBe(5);
    expect(layout.dominoCount).toBe(15);
    const bottomRow = rowOf(layout, 0);
    expect(bottomRow[1].u - bottomRow[0].u).toBeCloseTo(heckWallPitch(MINI.length, MINI.thickness));
    expect(rowOf(layout, 1)[0].v - bottomRow[0].v).toBeCloseTo(MINI.width);
  });
});

describe("heck wall flat indices", () => {
  it("turns a flat index into a row and place and back", () => {
    for (const counts of [
      { rowCount: 5, dominoesPerOddRow: 62, dominoesPerEvenRow: 62 },
      { rowCount: 5, dominoesPerOddRow: 5, dominoesPerEvenRow: 6 },
    ]) {
      const layout = layoutHeckWall({
        ...USERS_WALL,
        fitToBoard: false,
        rowCount: counts.rowCount,
        regularDominoesPerOddRow: counts.dominoesPerOddRow === counts.dominoesPerEvenRow ? 61 : 5,
        oddRowEndSupport: counts.dominoesPerOddRow === counts.dominoesPerEvenRow,
      });
      layout.dominoes.forEach((domino, flatIndex) => {
        expect(rowAndPlaceOf(counts, flatIndex)).toEqual({ row: domino.row, place: domino.place });
        expect(firstIndexOfRow(counts, domino.row) + domino.place).toBe(flatIndex);
      });
    }
  });
});
