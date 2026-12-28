import { describe, expect, it } from "vitest";

import type { DominoSurface } from "../object-types/base";
import { createDDObject, getColoringPlane, getDominoSurface } from "../object-types/registry";
import { placeFallWallDominoes } from "../object-types/fallWall/modeller";
import { fallWallLayout, type FallWallDDObject } from "../object-types/fallWall/object-model";
import { getFormFactorSize } from "../../form-factors/registry";
import { dominoFaces, type DominoFaces } from "./faces";
import { generateDominoes, ORIENTATION } from "./object-model";
import { visibleDominoFaces } from "./visibleFaces";

const SIZE = { length: 48, width: 24, thickness: 7.5 };

/** The build plane, from the world's origin. */
const BUILD_PLANE: DominoSurface = {
  origin: { x: 0, y: 0, z: 0 },
  across: { x: 1, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  width: 1000,
  height: 1000,
};

/** An upright plane facing the bottom of the build plane, its corner at x = -50, y = -20. */
const FRONT_PLANE: DominoSurface = {
  origin: { x: -50, y: -20, z: 0 },
  across: { x: 1, y: 0, z: 0 },
  up: { x: 0, y: 0, z: 1 },
  width: 1000,
  height: 1000,
};

/**
 * Standing dominoes turned to face the front plane, at the given places on the
 * build plane, each raised by its lift.
 */
function standingDominoes(places: { x: number; y: number; lift: number }[]) {
  const data = generateDominoes(places.length);
  places.forEach((place, i) => {
    data.positions[3 * i] = place.x;
    data.positions[3 * i + 1] = place.y;
    data.positions[3 * i + 2] = place.lift;
    data.directions[2 * i] = 0;
    data.directions[2 * i + 1] = -1;
  });
  return data;
}

/** Face `i` as the rectangle it covers on the plane. */
function faceRect(faces: DominoFaces, i: number) {
  const [left, right, down, up] = faces.halfExtents.subarray(4 * i, 4 * i + 4);
  return {
    minX: faces.centers[2 * i] - left,
    maxX: faces.centers[2 * i] + right,
    minY: faces.centers[2 * i + 1] - down,
    maxY: faces.centers[2 * i + 1] + up,
  };
}

const facesOf = (places: { x: number; y: number; lift: number }[]) =>
  visibleDominoFaces(standingDominoes(places), SIZE, ORIENTATION.STANDING, BUILD_PLANE, FRONT_PLANE);

describe("visibleDominoFaces", () => {
  it("gives a domino nothing covers its whole front", () => {
    const faces = facesOf([{ x: 0, y: 0, lift: 0 }]);
    const rect = faceRect(faces, 0);
    expect(rect.minX).toBeCloseTo(50 - SIZE.width / 2, 9);
    expect(rect.maxX).toBeCloseTo(50 + SIZE.width / 2, 9);
    expect(rect.minY).toBeCloseTo(0, 9);
    expect(rect.maxY).toBeCloseTo(SIZE.length, 9);
    expect(Array.from(faces.directions.subarray(0, 2))).toEqual([1, 0]);
  });

  it("takes away what a domino in front covers", () => {
    // The back domino stands higher, so its top shows above the front one.
    const faces = facesOf([
      { x: 0, y: 0, lift: 0 },
      { x: 0, y: 10, lift: 20 },
    ]);
    const front = faceRect(faces, 0);
    const back = faceRect(faces, 1);
    expect(front.minY).toBeCloseTo(0, 9);
    expect(front.maxY).toBeCloseTo(SIZE.length, 9);
    expect(back.minY).toBeCloseTo(SIZE.length, 9);
    expect(back.maxY).toBeCloseTo(20 + SIZE.length, 9);
    expect(back.maxX - back.minX).toBeCloseTo(SIZE.width, 9);
  });

  it("gives a domino wholly covered an empty face, in the middle of where it would be", () => {
    const faces = facesOf([
      { x: 0, y: 0, lift: 0 },
      { x: 0, y: 10, lift: 0 },
    ]);
    expect(Array.from(faces.halfExtents.subarray(4, 8))).toEqual([0, 0, 0, 0]);
    expect(faces.centers[2]).toBeCloseTo(50, 9);
    expect(faces.centers[3]).toBeCloseTo(SIZE.length / 2, 9);
  });

  it("gives the rectangle round what is left when that isn't a rectangle", () => {
    // The front domino is moved across a little, so what is left of the back
    // one is its top and a strip down its left side: an L.
    const faces = facesOf([
      { x: 6, y: 0, lift: 0 },
      { x: 0, y: 10, lift: 20 },
    ]);
    const back = faceRect(faces, 1);
    expect(back.minX).toBeCloseTo(50 - SIZE.width / 2, 9);
    expect(back.maxX).toBeCloseTo(50 + SIZE.width / 2, 9);
    expect(back.minY).toBeCloseTo(20, 9);
    expect(back.maxY).toBeCloseTo(20 + SIZE.length, 9);
  });

  it("lets nothing behind a domino cover it", () => {
    // The same two as above, but the taller one in front.
    const faces = facesOf([
      { x: 0, y: 10, lift: 0 },
      { x: 0, y: 0, lift: 20 },
    ]);
    const front = faceRect(faces, 1);
    expect(front.minY).toBeCloseTo(20, 9);
    expect(front.maxY).toBeCloseTo(20 + SIZE.length, 9);
    // And the one behind shows only below it.
    const back = faceRect(faces, 0);
    expect(back.minY).toBeCloseTo(0, 9);
    expect(back.maxY).toBeCloseTo(20, 9);
  });

  it("covers only where two share the plane", () => {
    // Side by side, one in front of the other: neither covers the other.
    const faces = facesOf([
      { x: 0, y: 0, lift: 0 },
      { x: 30, y: 10, lift: 0 },
    ]);
    expect(faceRect(faces, 1).maxY - faceRect(faces, 1).minY).toBeCloseTo(SIZE.length, 9);
  });
});

describe("a fall wall's faces", () => {
  /** A fall wall two walls wide and two high. */
  const wall: FallWallDDObject = {
    ...(createDDObject("fallWall", "DDO-2") as FallWallDDObject),
    position: { x: 500, y: 300 },
    wallsWide: 2,
    wallsHigh: 2,
  };
  const layout = fallWallLayout(wall);
  const size = getFormFactorSize(wall.formFactor);
  const faces = dominoFaces(wall, placeFallWallDominoes(wall));

  it("are the whole of the floor row, and the top rise of every row behind it", () => {
    // Each row, from the floor up.
    for (let row = 0; row < layout.rowCount; row++) {
      // Each domino in the row.
      for (let place = 0; place < layout.dominoesPerRow; place++) {
        const rect = faceRect(faces, row * layout.dominoesPerRow + place);
        const top = row * layout.rise + size.length;
        const bottom = row === 0 ? 0 : top - layout.rise;
        // To a thousandth of a mm: positions are stored as 32-bit numbers,
        // exact to only about that far from the origin.
        expect(rect.minY).toBeCloseTo(bottom, 3);
        expect(rect.maxY).toBeCloseTo(top, 3);
        // Across, the whole domino, measured from the plane's corner at the
        // leftmost domino's left edge.
        const centerX = layout.firstCenterX + place * layout.pitch - layout.dominoesLeft;
        expect(rect.minX).toBeCloseTo(centerX - size.width / 2, 3);
        expect(rect.maxX).toBeCloseTo(centerX + size.width / 2, 3);
      }
    }
  });

  it("tile the front of the walls up the rows with no gaps", () => {
    // Each row's face starts where the one below it ends.
    for (let row = 1; row < layout.rowCount; row++) {
      const below = faceRect(faces, (row - 1) * layout.dominoesPerRow);
      const above = faceRect(faces, row * layout.dominoesPerRow);
      expect(above.minY).toBeCloseTo(below.maxY, 3);
    }
    // And the top row's reaches the top of the coloring plane.
    const plane = getColoringPlane(wall)!;
    expect(faceRect(faces, layout.dominoCount - 1).maxY).toBeCloseTo(plane.height, 3);
  });

  it("are worked out on the coloring plane, not the build plane the dominoes stand on", () => {
    expect(getDominoSurface(wall)!.up).toEqual({ x: 0, y: 1, z: 0 });
    expect(getColoringPlane(wall)!.up).toEqual({ x: 0, y: 0, z: 1 });
  });
});
