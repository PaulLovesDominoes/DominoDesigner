import { describe, expect, it } from "vitest";

import {
  footprintBounds,
  footprintCorners,
  footprintInsideRect,
  footprintTouchesRect,
  pointInFootprint,
  type SideHalfExtents,
} from "./orientedRect";

/** A pro domino's footprint: half its thickness along the direction, half its width across. */
const PRO_HALF: SideHalfExtents = { left: 3.75, right: 3.75, down: 12, up: 12 };

/** The unit vector at `degrees` from +x. */
const directionAt = (degrees: number): [number, number] => [
  Math.cos((degrees * Math.PI) / 180),
  Math.sin((degrees * Math.PI) / 180),
];

describe("a domino that hasn't been turned", () => {
  it("has its thickness along x and its width along y", () => {
    expect(footprintBounds(10, 20, 1, 0, PRO_HALF)).toEqual({
      minX: 6.25,
      maxX: 13.75,
      minY: 8,
      maxY: 32,
    });
  });

  it("puts uneven room on the sides it was given", () => {
    const room = { left: 3.75, right: 5.75, down: 12, up: 13 };
    expect(footprintBounds(0, 0, 1, 0, room)).toEqual({ minX: -3.75, maxX: 5.75, minY: -12, maxY: 13 });
  });

  it("touches a rectangle exactly when its bounds do", () => {
    // Just clear of the right side, then just touching it.
    expect(footprintTouchesRect(0, 0, 1, 0, PRO_HALF, { minX: 3.8, maxX: 10, minY: -1, maxY: 1 })).toBe(false);
    expect(footprintTouchesRect(0, 0, 1, 0, PRO_HALF, { minX: 3.75, maxX: 10, minY: -1, maxY: 1 })).toBe(true);
  });
});

describe("a domino turned a quarter-turn", () => {
  it("has its width along x and its thickness along y", () => {
    const bounds = footprintBounds(0, 0, 0, 1, PRO_HALF);
    expect(bounds.minX).toBeCloseTo(-12, 9);
    expect(bounds.maxX).toBeCloseTo(12, 9);
    expect(bounds.minY).toBeCloseTo(-3.75, 9);
    expect(bounds.maxY).toBeCloseTo(3.75, 9);
  });

  it("turns uneven room with it: forward along the direction is now up", () => {
    const room = { left: 3.75, right: 5.75, down: 12, up: 12 };
    const bounds = footprintBounds(0, 0, 0, 1, room);
    expect(bounds.minY).toBeCloseTo(-3.75, 9);
    expect(bounds.maxY).toBeCloseTo(5.75, 9);
  });
});

describe("a domino turned 45°", () => {
  const [directionX, directionY] = directionAt(45);

  it("has corners where its sides put them", () => {
    const corners = new Array<number>(8);
    footprintCorners(0, 0, directionX, directionY, PRO_HALF, corners);
    // Every corner is the same distance from the center: half the diagonal.
    const halfDiagonal = Math.hypot(3.75, 12);
    for (let corner = 0; corner < 4; corner++) {
      expect(Math.hypot(corners[2 * corner], corners[2 * corner + 1])).toBeCloseTo(halfDiagonal, 9);
    }
    // Back-down then forward-down are a thickness apart, along the direction.
    expect(corners[2] - corners[0]).toBeCloseTo(7.5 * directionX, 9);
    expect(corners[3] - corners[1]).toBeCloseTo(7.5 * directionY, 9);
  });

  it("is held by bounds wider than its own sides", () => {
    // At 45° each side leans equally into both axes.
    const reach = (3.75 + 12) * Math.SQRT1_2;
    const bounds = footprintBounds(0, 0, directionX, directionY, PRO_HALF);
    expect(bounds.maxX).toBeCloseTo(reach, 9);
    expect(bounds.maxY).toBeCloseTo(reach, 9);
  });

  it("doesn't touch a rectangle that only reaches the empty corner of its bounds", () => {
    // A small box in the bounds' top-right corner, which the turned domino
    // doesn't reach: the bounds alone would wrongly say it touches.
    const reach = (3.75 + 12) * Math.SQRT1_2;
    const corner = { minX: reach - 1, maxX: reach, minY: reach - 1, maxY: reach };
    expect(footprintTouchesRect(0, 0, directionX, directionY, PRO_HALF, corner)).toBe(false);
  });

  it("touches a rectangle over its middle, and one crossing its far end", () => {
    expect(
      footprintTouchesRect(0, 0, directionX, directionY, PRO_HALF, { minX: -1, maxX: 1, minY: -1, maxY: 1 }),
    ).toBe(true);
    // The far end of its width, at 135° from the center.
    const [endX, endY] = [-11.9 * Math.SQRT1_2, 11.9 * Math.SQRT1_2];
    expect(
      footprintTouchesRect(0, 0, directionX, directionY, PRO_HALF, {
        minX: endX - 0.05,
        maxX: endX + 0.05,
        minY: endY - 0.05,
        maxY: endY + 0.05,
      }),
    ).toBe(true);
  });

  it("is inside a rectangle only when its bounds are", () => {
    const reach = (3.75 + 12) * Math.SQRT1_2;
    const exact = { minX: -reach, maxX: reach, minY: -reach, maxY: reach };
    expect(footprintInsideRect(0, 0, directionX, directionY, PRO_HALF, exact)).toBe(true);
    const tooSmall = { minX: -reach + 0.1, maxX: reach, minY: -reach, maxY: reach };
    expect(footprintInsideRect(0, 0, directionX, directionY, PRO_HALF, tooSmall)).toBe(false);
  });

  it("holds the points on its own axes out to its sides, and nothing past them", () => {
    // Along the direction, out to half the thickness.
    expect(pointInFootprint(0, 0, directionX, directionY, PRO_HALF, 3.7 * directionX, 3.7 * directionY)).toBe(true);
    expect(pointInFootprint(0, 0, directionX, directionY, PRO_HALF, 3.8 * directionX, 3.8 * directionY)).toBe(false);
    // Across, out to half the width.
    expect(pointInFootprint(0, 0, directionX, directionY, PRO_HALF, -11.9 * directionY, 11.9 * directionX)).toBe(true);
    expect(pointInFootprint(0, 0, directionX, directionY, PRO_HALF, -12.1 * directionY, 12.1 * directionX)).toBe(false);
  });
});
