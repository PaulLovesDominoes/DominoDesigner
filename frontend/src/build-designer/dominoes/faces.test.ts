import { describe, expect, it } from "vitest";

import { createDDObject, getDominoExpansion } from "../object-types/registry";
import type { FieldElementDDObject } from "../object-types/fieldElement/object-model";
import { normalizeCircleField, type CircleFieldDDObject } from "../object-types/circleField/object-model";
import { placeCircleFieldDominoes } from "../object-types/circleField/modeller";
import { dominoFootprintHalfExtents } from "./footprint";
import { generateDominoes } from "./object-model";
import {
  dominoFaces,
  dominoFacesWithRoom,
  dominoFootprintFaces,
  footprintFaces,
  newFaceHalfExtents,
  readFaceHalfExtents,
  type DominoFaces,
} from "./faces";
import type { DominoData } from "./object-model";

/** Checks every face's center and direction are its domino's own. */
function expectFacesAtDominoes(faces: DominoFaces, data: DominoData) {
  expect(faces.count).toBe(data.count);
  // Every domino in turn.
  for (let i = 0; i < data.count; i++) {
    expect(faces.centers[2 * i]).toBeCloseTo(data.positions[3 * i], 6);
    expect(faces.centers[2 * i + 1]).toBeCloseTo(data.positions[3 * i + 1], 6);
    expect(faces.directions[2 * i]).toBeCloseTo(data.directions[2 * i], 6);
    expect(faces.directions[2 * i + 1]).toBeCloseTo(data.directions[2 * i + 1], 6);
  }
}

/** Checks every face reaches exactly `half` on each side. */
function expectEveryFaceReaches(faces: DominoFaces, half: ReturnType<typeof newFaceHalfExtents>) {
  const read = newFaceHalfExtents();
  // Every domino in turn.
  for (let i = 0; i < faces.count; i++) {
    readFaceHalfExtents(faces, i, read);
    expect(read.left).toBeCloseTo(half.left, 6);
    expect(read.right).toBeCloseTo(half.right, 6);
    expect(read.down).toBeCloseTo(half.down, 6);
    expect(read.up).toBeCloseTo(half.up, 6);
  }
}

describe("a domino's faces, for an element seen straight onto its domino surface", () => {
  // A small field, its dominoes placed a little apart.
  const field = createDDObject("fieldElement", "DDO-2") as FieldElementDDObject;
  const data = generateDominoes(6);
  for (let i = 0; i < data.count; i++) {
    data.positions[3 * i] = 10 + 12 * i;
    data.positions[3 * i + 1] = 40;
  }

  it("are the dominoes' own footprints, at the domino's own size", () => {
    const faces = dominoFaces(field, data);
    expectFacesAtDominoes(faces, data);
    // The footprint with no room round it.
    const footprint = dominoFootprintHalfExtents(field);
    const room = getDominoExpansion(field)!;
    expectEveryFaceReaches(faces, {
      left: footprint.left - room.x0,
      right: footprint.right - room.x1,
      down: footprint.down - room.y0,
      up: footprint.up - room.y1,
    });
  });

  it("take in the room the element gives its dominoes, for plans and mapping", () => {
    const faces = dominoFootprintFaces(field, data);
    expectFacesAtDominoes(faces, data);
    expectEveryFaceReaches(faces, dominoFootprintHalfExtents(field));
  });

  it("are worked out once, and again only for a new element or new dominoes", () => {
    expect(dominoFaces(field, data)).toBe(dominoFaces(field, data));
    // The same element grown by the same room, asked twice.
    const room = getDominoExpansion(field);
    expect(dominoFacesWithRoom(field, data, room)).toBe(dominoFacesWithRoom(field, data, room));
    // An edited element is a new object, so its faces are worked out again.
    const edited = { ...field, dominoSpacing: field.dominoSpacing + 1 };
    expect(dominoFaces(edited, data)).not.toBe(dominoFaces(field, data));
    // A fresh layout is a new DominoData, so its faces are too.
    const relaidOut = generateDominoes(data.count);
    expect(dominoFaces(field, relaidOut)).not.toBe(dominoFaces(field, data));
  });

  it("grown by no room at all are the bare faces themselves", () => {
    const none = { x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0 };
    expect(dominoFacesWithRoom(field, data, none)).toBe(dominoFaces(field, data));
    expect(dominoFacesWithRoom(field, data, undefined)).toBe(dominoFaces(field, data));
  });
});

describe("a turned domino's faces", () => {
  // A circle field, whose dominoes are turned all the way round each circle.
  const circleField = normalizeCircleField({
    ...(createDDObject("circleField", "DDO-3") as CircleFieldDDObject),
    circleCount: 4,
  });
  const data = placeCircleFieldDominoes(circleField);

  it("keep each domino's own center and turn", () => {
    const faces = dominoFootprintFaces(circleField, data);
    expectFacesAtDominoes(faces, data);
    expectEveryFaceReaches(faces, dominoFootprintHalfExtents(circleField));
  });
});

describe("footprintFaces", () => {
  it("gives every face the reach it is handed, on each side", () => {
    const data = generateDominoes(3);
    const half = { left: 1, right: 2, down: 3, up: 4 };
    const faces = footprintFaces(data, half);
    expectFacesAtDominoes(faces, data);
    expectEveryFaceReaches(faces, half);
  });
});
