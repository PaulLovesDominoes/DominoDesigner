import { describe, expect, it } from "vitest";

import { createDDObject } from "../object-types/registry";
import { normalizeCircleField, type CircleFieldDDObject } from "../object-types/circleField/object-model";
import { placeCircleFieldDominoes } from "../object-types/circleField/modeller";
import { footprintBounds } from "../../utils/orientedRect";
import { layoutHeckWall, type HeckWallLayout } from "../object-types/heckWall/layout";
import { dominoFootprintHalfExtents } from "./footprint";
import { dominoFaces, dominoFootprintFaces, footprintFaces } from "./faces";
import {
  generateDominoes,
  indicesWithCentersBetween,
  nearestInDirection,
  type Direction,
} from "./object-model";

const DIRECTIONS: Direction[] = ["+x", "-x", "+y", "-y"];

describe("an arrow key on a field", () => {
  // A field's grid: columns a short pitch apart, rows a long one, as a
  // field's dominoes are, laid out row by row from the bottom left.
  const columns = 6;
  const rows = 4;
  const columnPitch = 15;
  const rowPitch = 50;
  const data = generateDominoes(columns * rows);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const i = row * columns + column;
      data.positions[3 * i] = column * columnPitch;
      data.positions[3 * i + 1] = row * rowPitch;
    }
  }

  it("steps to the next domino along the row or column, and nowhere past the edge", () => {
    // The faces a standing pro domino has seen from above: its thickness along
    // x, its width along y. That is the span the axes rule steps within.
    const standingProSpan = { left: 3.75, right: 3.75, down: 12, up: 12 };
    const faces = footprintFaces(data, standingProSpan);
    // Every domino, every direction.
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const i = row * columns + column;
        const at = (r: number, c: number) =>
          r >= 0 && r < rows && c >= 0 && c < columns ? r * columns + c : undefined;
        // Both rules, since a field declares arrowKeysFollowAxes and the
        // default must agree with it on a grid.
        for (const followAxes of [false, true]) {
          expect(nearestInDirection(faces, i, "+x", followAxes)).toBe(at(row, column + 1));
          expect(nearestInDirection(faces, i, "-x", followAxes)).toBe(at(row, column - 1));
          expect(nearestInDirection(faces, i, "+y", followAxes)).toBe(at(row + 1, column));
          expect(nearestInDirection(faces, i, "-y", followAxes)).toBe(at(row - 1, column));
        }
      }
    }
  });

  it("Shift+Arrow takes exactly the rows and columns between the two corners", () => {
    // The most room a field ever gives a domino: a whole pitch, as with Expand
    // on, so the box reaches as close to the next row out as it ever does.
    const half = {
      left: columnPitch / 2,
      right: columnPitch / 2,
      down: rowPitch / 2,
      up: rowPitch / 2,
    };
    const faces = footprintFaces(data, half);
    // Every pair of corners.
    for (let first = 0; first < data.count; first++) {
      for (let second = 0; second < data.count; second++) {
        const firstRow = Math.floor(first / columns);
        const secondRow = Math.floor(second / columns);
        const firstColumn = first % columns;
        const secondColumn = second % columns;
        // The rectangle of rows and columns, in index order.
        const expected: number[] = [];
        for (let row = Math.min(firstRow, secondRow); row <= Math.max(firstRow, secondRow); row++) {
          for (
            let column = Math.min(firstColumn, secondColumn);
            column <= Math.max(firstColumn, secondColumn);
            column++
          ) {
            expected.push(row * columns + column);
          }
        }
        expect(indicesWithCentersBetween(faces, first, second)).toEqual(expected);
      }
    }
  });
});

describe("an arrow key on a heck wall", () => {
  // Small walls in two sizes, with both row endings: the angle to the nearest
  // domino in the next row depends on the domino's size, which is why a fixed
  // cone can't keep a step in its row.
  const walls = [
    { name: "pro", length: 48, width: 24, thickness: 7.5 },
    { name: "mini", length: 24, width: 12, thickness: 4 },
  ].flatMap((size) =>
    [false, true].map((oddRowEndSupport) => ({
      name: `${size.name}, ${oddRowEndSupport ? "end support" : "no end support"}`,
      // A flat domino's span: its length across the face, its width up it.
      span: {
        left: size.length / 2,
        right: size.length / 2,
        down: size.width / 2,
        up: size.width / 2,
      },
      layout: layoutHeckWall({
        dominoLength: size.length,
        dominoWidth: size.width,
        overlap: size.thickness,
        boardWidth: 500,
        boardHeight: 200,
        floorGap: 0,
        triggerBoardHeight: 30,
        fitToBoard: true,
        rowCount: 0,
        regularDominoesPerOddRow: 0,
        oddRowEndSupport,
      }),
    })),
  );

  /** The wall's dominoes as the heck wall's modeller writes them: centers on the face. */
  function dominoesOf(layout: HeckWallLayout) {
    const data = generateDominoes(layout.dominoCount);
    layout.dominoes.forEach((domino, i) => {
      data.positions[3 * i] = domino.u;
      data.positions[3 * i + 1] = domino.v;
    });
    return data;
  }

  for (const { name, span, layout } of walls) {
    // Each domino's face, seen face-on to the board, is its flat outline.
    const faces = footprintFaces(dominoesOf(layout), span);
    /** The flat index of the domino at this row and place, or -1 if there is none. */
    const at = (row: number, place: number) =>
      layout.dominoes.findIndex((domino) => domino.row === row && domino.place === place);

    it(`goes diagonally under the default rule, which is why the wall opts out (${name})`, () => {
      // From the first domino in the bottom row, Right finds the domino up and
      // to the right in the staggered row above.
      const target = nearestInDirection(faces, at(0, 0), "+x");
      expect(target).toBeDefined();
      expect(layout.dominoes[target!].row).toBe(1);
    });

    it(`keeps Left/Right in the row, along the axes (${name})`, () => {
      // Every domino, both directions: the next place along the row, or
      // nowhere at the row's end.
      layout.dominoes.forEach((from, fromIndex) => {
        expect(nearestInDirection(faces, fromIndex, "+x", true) ?? -1).toBe(
          at(from.row, from.place + 1),
        );
        expect(nearestInDirection(faces, fromIndex, "-x", true) ?? -1).toBe(
          at(from.row, from.place - 1),
        );
      });
    });

    it(`keeps Up/Down straight up and down the wall, along the axes (${name})`, () => {
      // Every domino, both directions.
      layout.dominoes.forEach((from, fromIndex) => {
        for (const direction of ["+y", "-y"] as const) {
          const rowStep = direction === "+y" ? 1 : -1;
          const target = nearestInDirection(faces, fromIndex, direction, true);
          // Is there a domino in the very next row overlapping this one by
          // more than half its length? Only at the wall's ends, where a row's
          // end domino sits off from its neighbor by just the overlap.
          const nextRowOverlapping = layout.dominoes.findIndex(
            (domino) =>
              domino.row === from.row + rowStep && Math.abs(domino.u - from.u) < span.left,
          );
          if (nextRowOverlapping >= 0) {
            // Then that one, rather than skipping a row.
            expect(target).toBe(nextRowOverlapping);
          } else if (target !== undefined) {
            // Otherwise the domino directly above or below, two rows away
            // (or nowhere, past the top or bottom).
            const to = layout.dominoes[target];
            expect(Math.abs(to.u - from.u)).toBeLessThan(1e-3);
            expect(to.row - from.row).toBe(2 * rowStep);
          }
        }
      });
    });

    it(`walks straight down the wall's left edge (${name})`, () => {
      // The reported case: row 1 starts with an end domino, one overlap left of
      // row 0's first domino. Down from it takes row 0's, and Up comes back.
      expect(nearestInDirection(faces, at(1, 0), "-y", true)).toBe(at(0, 0));
      expect(nearestInDirection(faces, at(0, 0), "+y", true)).toBe(at(1, 0));
      // Away from the edge, the staggered neighbors are half a pitch off, so Up
      // goes to the domino directly above, two rows up.
      expect(nearestInDirection(faces, at(0, 1), "+y", true)).toBe(at(2, 1));
    });
  }
});

describe("Shift+Arrow on a circle field", () => {
  // The settings of the circle the missing dominoes were reported on: the
  // domino trigger, pro, 25 circles.
  const circleField = normalizeCircleField({
    ...(createDDObject("circleField", "DDO-2") as CircleFieldDDObject),
    triggerMethod: "dominoTrigger",
    circleCount: 25,
    dominoesAddedPerCircle: 4,
    dominoSpacing: 1,
    triggerSpacing: 11.25,
    minCircleGap: 7.5,
  });
  const data = placeCircleFieldDominoes(circleField);
  const half = dominoFootprintHalfExtents(circleField);

  /** The domino whose center is nearest a point. */
  const nearestTo = (x: number, y: number) => {
    let best = 0;
    for (let i = 1; i < data.count; i++) {
      const distance = Math.hypot(data.positions[3 * i] - x, data.positions[3 * i + 1] - y);
      const bestDistance = Math.hypot(data.positions[3 * best] - x, data.positions[3 * best + 1] - y);
      if (distance < bestDistance) best = i;
    }
    return best;
  };

  /** How far a domino reaches, measured round its turned outline. */
  const extentOf = (i: number) =>
    footprintBounds(
      data.positions[3 * i],
      data.positions[3 * i + 1],
      data.directions[2 * i],
      data.directions[2 * i + 1],
      half,
    );

  // Corners like the reports': one up and to the left of the center, on an
  // outer circle, and one down and to the right, on an inner one; and the
  // other way round, both on the left side, as in the second report.
  const middle = circleField.outerRadius;
  it.each([
    ["upper left to lower right", [-300, 200], [100, -150]],
    ["along the left side", [-330, 120], [-150, -40]],
  ] as const)("from the %s, takes every domino whose center is in the box", (_, firstOffset, secondOffset) => {
    const firstCorner = nearestTo(middle + firstOffset[0], middle + firstOffset[1]);
    const secondCorner = nearestTo(middle + secondOffset[0], middle + secondOffset[1]);
    const selected = indicesWithCentersBetween(
      dominoFootprintFaces(circleField, data),
      firstCorner,
      secondCorner,
    );

    expect(selected).toContain(firstCorner);
    expect(selected).toContain(secondCorner);

    // The box reaching the two corner dominoes' outer edges.
    const first = extentOf(firstCorner);
    const second = extentOf(secondCorner);
    const minX = Math.min(first.minX, second.minX);
    const maxX = Math.max(first.maxX, second.maxX);
    const minY = Math.min(first.minY, second.minY);
    const maxY = Math.max(first.maxY, second.maxY);

    // Every domino whose center is in that box is taken, and no other.
    const selectedSet = new Set(selected);
    for (let i = 0; i < data.count; i++) {
      const x = data.positions[3 * i];
      const y = data.positions[3 * i + 1];
      const inside = x >= minX && x <= maxX && y >= minY && y <= maxY;
      expect(selectedSet.has(i)).toBe(inside);
    }

    // Dominoes along the box's edges reach past it, being turned; testing
    // whole outlines, as this once did, left every one of them out.
    const reachingPastTheBox = selected.filter((i) => {
      const reach = extentOf(i);
      return reach.minX < minX || reach.maxX > maxX || reach.minY < minY || reach.maxY > maxY;
    });
    expect(reachingPastTheBox.length).toBeGreaterThan(0);

    // And some have their centers outside the box between the two corner
    // centers; a box only that big, as this once was, left them out.
    const centerBox = {
      minX: Math.min(data.positions[3 * firstCorner], data.positions[3 * secondCorner]),
      maxX: Math.max(data.positions[3 * firstCorner], data.positions[3 * secondCorner]),
      minY: Math.min(data.positions[3 * firstCorner + 1], data.positions[3 * secondCorner + 1]),
      maxY: Math.max(data.positions[3 * firstCorner + 1], data.positions[3 * secondCorner + 1]),
    };
    const outsideCenterBox = selected.filter((i) => {
      const x = data.positions[3 * i];
      const y = data.positions[3 * i + 1];
      return x < centerBox.minX || x > centerBox.maxX || y < centerBox.minY || y > centerBox.maxY;
    });
    expect(outsideCenterBox.length).toBeGreaterThan(0);
  });
});

/** A lever circle field of 20 circles, laid out as its modeller lays it out. */
function leverCircleField(dominoesAddedPerCircle: 4 | 6) {
  const circleField = normalizeCircleField({
    ...(createDDObject("circleField", "DDO-2") as CircleFieldDDObject),
    triggerMethod: "lever",
    circleCount: 20,
    dominoesAddedPerCircle,
  });
  return { circleField, data: placeCircleFieldDominoes(circleField) };
}

describe("an arrow key on a circle field", () => {
  // Circles of 8, 12, 16 and so on, with nothing inside the 8.
  const { circleField, data } = leverCircleField(4);
  const faces = dominoFaces(circleField, data);

  /** The flat index of a place round a circle, counting the 8 as circle 0. */
  const indexOf = (circleIndex: number, place: number) => {
    let firstIndex = 0;
    for (let inner = 0; inner < circleIndex; inner++) firstIndex += 8 + 4 * inner;
    return firstIndex + place;
  };
  const countOf = (circleIndex: number) => 8 + 4 * circleIndex;

  it("from a domino on the left axis, goes right to the next circle in and up along its own circle", () => {
    const circleIndex = 10;
    // Places go counterclockwise from the bottom, so the left axis is three quarters of the way round.
    const onLeftAxis = indexOf(circleIndex, (3 * countOf(circleIndex)) / 4);
    expect(nearestInDirection(faces, onLeftAxis, "+x")).toBe(
      indexOf(circleIndex - 1, (3 * countOf(circleIndex - 1)) / 4),
    );
    expect(nearestInDirection(faces, onLeftAxis, "-x")).toBe(
      indexOf(circleIndex + 1, (3 * countOf(circleIndex + 1)) / 4),
    );
    // Going up the left side of a circle is going back towards the top, one place.
    expect(nearestInDirection(faces, onLeftAxis, "+y")).toBe(onLeftAxis - 1);
    expect(nearestInDirection(faces, onLeftAxis, "-y")).toBe(onLeftAxis + 1);
  });

  // Both growth settings: growing by 6, every other circle has a space on the
  // left and right axes, which once made a step skip that circle.
  it.each([4, 6] as const)(
    "growing by %i, never jumps further than a neighbor, and always goes the way the arrow points",
    (dominoesAddedPerCircle) => {
      const { circleField, data } = leverCircleField(dominoesAddedPerCircle);
      const faces = dominoFaces(circleField, data);
      // A step to a neighbor, in its own circle or the next, is well inside
      // two dominoes' width and spacing.
      const neighborLimit = 2 * (circleField.dominoSpacing + 24);
      // Every domino, every direction.
      for (let i = 0; i < data.count; i++) {
        for (const direction of DIRECTIONS) {
          const target = nearestInDirection(faces, i, direction);
          if (target === undefined) continue;
          const stepX = data.positions[3 * target] - data.positions[3 * i];
          const stepY = data.positions[3 * target + 1] - data.positions[3 * i + 1];
          // The circle of 8 is the one exception: a step across its empty
          // middle has nothing nearer to go to.
          const inCircleOfEight = i < 8;
          if (!inCircleOfEight) expect(Math.hypot(stepX, stepY)).toBeLessThan(neighborLimit);
          // Less than 45° off the arrow.
          const ahead =
            direction === "+x" ? stepX : direction === "-x" ? -stepX : direction === "+y" ? stepY : -stepY;
          const sideways = direction === "+x" || direction === "-x" ? Math.abs(stepY) : Math.abs(stepX);
          expect(ahead).toBeGreaterThan(0);
          expect(sideways).toBeLessThan(ahead);
        }
      }
    },
  );
});
