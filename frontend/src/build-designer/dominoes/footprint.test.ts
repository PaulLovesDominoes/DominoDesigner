import { describe, expect, it } from "vitest";

import { halfExtentsOf } from "./footprint";
import { ORIENTATION, orientedDominoSize } from "./object-model";

// Written out rather than read from the form factor registry, so the test
// says plainly which measurement lands where.
const SIZE = { length: 48, width: 24, thickness: 7.5 };

describe("a domino's footprint on its surface", () => {
  it("is thickness along by width across for a standing domino", () => {
    expect(halfExtentsOf(SIZE, undefined, ORIENTATION.STANDING)).toEqual({
      left: SIZE.thickness / 2,
      right: SIZE.thickness / 2,
      down: SIZE.width / 2,
      up: SIZE.width / 2,
    });
  });

  it("defaults to standing", () => {
    expect(halfExtentsOf(SIZE, undefined)).toEqual(halfExtentsOf(SIZE, undefined, ORIENTATION.STANDING));
  });

  it("is thickness along by length across for a sideways domino", () => {
    expect(halfExtentsOf(SIZE, undefined, ORIENTATION.SIDEWAYS)).toEqual({
      left: SIZE.thickness / 2,
      right: SIZE.thickness / 2,
      down: SIZE.length / 2,
      up: SIZE.length / 2,
    });
  });

  it("is length along by width across for a flat domino", () => {
    expect(halfExtentsOf(SIZE, undefined, ORIENTATION.FLAT)).toEqual({
      left: SIZE.length / 2,
      right: SIZE.length / 2,
      down: SIZE.width / 2,
      up: SIZE.width / 2,
    });
  });

  it("adds the room on each side whichever way the domino lies", () => {
    const room = { x0: 1, x1: 2, y0: 3, y1: 4, z0: 0, z1: 0 };
    for (const orientation of [ORIENTATION.STANDING, ORIENTATION.SIDEWAYS, ORIENTATION.FLAT]) {
      const bare = halfExtentsOf(SIZE, undefined, orientation);
      expect(halfExtentsOf(SIZE, room, orientation)).toEqual({
        left: bare.left + room.x0,
        right: bare.right + room.x1,
        down: bare.down + room.y0,
        up: bare.up + room.y1,
      });
    }
  });

  it("stands each orientation up off its surface by the measurement left over", () => {
    expect(orientedDominoSize(SIZE, ORIENTATION.STANDING).up).toBe(SIZE.length);
    expect(orientedDominoSize(SIZE, ORIENTATION.SIDEWAYS).up).toBe(SIZE.width);
    expect(orientedDominoSize(SIZE, ORIENTATION.FLAT).up).toBe(SIZE.thickness);
  });
});
