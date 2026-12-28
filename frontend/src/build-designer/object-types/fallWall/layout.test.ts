import { describe, expect, it } from "vitest";

import {
  dominoCenterX,
  layoutFallWall,
  MIN_RISE_MM,
  MIN_STAIRS,
  rowAndPlaceOf,
  rowCenterY,
  rowFloorZ,
  wallAcrossOfPlace,
  wallFirstPlaces,
  wallFirstRows,
  wallOffset,
  wallUpOfRow,
  type FallWallLayoutSettings,
} from "./layout";

const INCH = 25.4;

/** A pro fall wall as builders make them, the shape the app starts with. */
const PRO_SETTINGS: FallWallLayoutSettings = {
  dominoLength: 48,
  dominoWidth: 24,
  dominoThickness: 7.5,
  wallsWide: 1,
  wallsHigh: 1,
  wallWidth: 24 * INCH,
  stairs: 24,
  rise: 1 * INCH,
  tread: 0.5 * INCH,
  landingDepth: 4 * INCH,
  dominoesPerWall: 76 / 3,
};

const layoutWith = (changes: Partial<FallWallLayoutSettings>) =>
  layoutFallWall({ ...PRO_SETTINGS, ...changes });

describe("layoutFallWall: dominoes across a row", () => {
  it("rounds walls wide × dominoes per wall to whole dominoes", () => {
    expect(layoutWith({ wallsWide: 1 }).dominoesPerRow).toBe(25);
    expect(layoutWith({ wallsWide: 2 }).dominoesPerRow).toBe(51);
    expect(layoutWith({ wallsWide: 3 }).dominoesPerRow).toBe(76);
  });

  it("spaces them a wall's width over the dominoes per wall", () => {
    const layout = layoutWith({});
    expect(layout.pitch).toBeCloseTo(PRO_SETTINGS.wallWidth / PRO_SETTINGS.dominoesPerWall, 9);
  });

  it("never overlaps neighbours in a row", () => {
    // Asking for more than fit shoulder to shoulder is held to what fits.
    const layout = layoutWith({ dominoesPerWall: 100 });
    expect(layout.pitch).toBeGreaterThanOrEqual(PRO_SETTINGS.dominoWidth);
    expect(layout.dominoesPerWall).toBeCloseTo(PRO_SETTINGS.wallWidth / PRO_SETTINGS.dominoWidth, 9);
  });

  it("centers the row on the walls", () => {
    // Each wall count, from one to three.
    for (const wallsWide of [1, 2, 3]) {
      const layout = layoutWith({ wallsWide });
      const wallsWidth = wallsWide * PRO_SETTINGS.wallWidth;
      expect(layout.dominoesLeft).toBeCloseTo(wallsWidth - layout.dominoesRight, 9);
    }
  });

  it("lets a row hang past the end walls, and the footprint take it in", () => {
    // Shoulder to shoulder, a wall holds a little over four and a half
    // dominoes, which rounds up to five: more than the wall.
    const layout = layoutWith({ wallWidth: 110, dominoesPerWall: 110 / 24 });
    expect(layout.dominoesPerRow).toBe(5);
    expect(layout.dominoesLeft).toBeCloseTo(-5, 9);
    expect(layout.footprintMinX).toBe(layout.dominoesLeft);
    expect(layout.footprintMaxX).toBe(layout.dominoesRight);
  });
});

describe("layoutFallWall: rows", () => {
  it("has a row on every stair of the stack, and one on the floor", () => {
    expect(layoutWith({ wallsHigh: 1 }).rowCount).toBe(25);
    expect(layoutWith({ wallsHigh: 2 }).rowCount).toBe(49);
    expect(layoutWith({ wallsHigh: 3 }).rowCount).toBe(73);
    const layout = layoutWith({ wallsWide: 3, wallsHigh: 3 });
    expect(layout.dominoCount).toBe(73 * 76);
  });

  it("stands each row at the back of its tread, against the riser above it", () => {
    const layout = layoutWith({});
    const thickness = PRO_SETTINGS.dominoThickness;
    // Every row, from the floor up.
    for (let row = 0; row < layout.rowCount; row++) {
      const back = rowCenterY(layout, row, thickness) + thickness / 2;
      const front = back - thickness;
      // The riser above row r is at y = rT, and the tread it stands on starts
      // one tread in front of that (the floor row has the floor in front).
      expect(back).toBeCloseTo(row * layout.tread, 9);
      if (row > 0) expect(front).toBeGreaterThanOrEqual((row - 1) * layout.tread - 1e-9);
      expect(rowFloorZ(layout, row)).toBeCloseTo(row * layout.rise, 9);
    }
  });

  it("stands the top row on the landing, where the next riser would be", () => {
    const layout = layoutWith({});
    const topRow = layout.rowCount - 1;
    const back = rowCenterY(layout, topRow, PRO_SETTINGS.dominoThickness) + PRO_SETTINGS.dominoThickness / 2;
    const landingFront = (layout.stairs - 1) * layout.tread;
    expect(back).toBeGreaterThan(landingFront);
    expect(back).toBeLessThanOrEqual(landingFront + layout.landingDepth);
    expect(rowFloorZ(layout, topRow)).toBeCloseTo(layout.stairs * layout.rise, 9);
    expect(layout.dominoesTop).toBeCloseTo(layout.stairs * layout.rise + PRO_SETTINGS.dominoLength, 9);
  });

  it("starts a stacked wall one tread behind the last riser of the wall below", () => {
    const layout = layoutWith({ wallsHigh: 2 });
    const above = wallOffset(layout, 1);
    // The landing row of the wall below stands against the upper wall's first riser.
    const landingRow = layout.stairs;
    const back = rowCenterY(layout, landingRow, PRO_SETTINGS.dominoThickness) + PRO_SETTINGS.dominoThickness / 2;
    expect(back).toBeCloseTo(above.y, 9);
    expect(rowFloorZ(layout, landingRow)).toBeCloseTo(above.z, 9);
    // And the footprint reaches the back of the upper wall.
    expect(layout.footprintMaxY).toBeCloseTo(above.y + layout.wallDepth, 9);
  });
});

describe("layoutFallWall: limits", () => {
  it("holds every setting to its limit", () => {
    const layout = layoutWith({
      wallsWide: 0,
      wallsHigh: -2,
      stairs: 1,
      rise: 0,
      tread: 1,
      landingDepth: 0,
      dominoesPerWall: 0,
    });
    expect(layout.wallsWide).toBe(1);
    expect(layout.wallsHigh).toBe(1);
    expect(layout.stairs).toBe(MIN_STAIRS);
    expect(layout.rise).toBe(MIN_RISE_MM);
    expect(layout.tread).toBe(PRO_SETTINGS.dominoThickness);
    expect(layout.landingDepth).toBe(layout.tread);
    expect(layout.dominoesPerWall).toBe(1);
  });

  it("treats a missing value as its limit", () => {
    const layout = layoutWith({ stairs: Number.NaN, rise: Number.NaN });
    expect(layout.stairs).toBe(MIN_STAIRS);
    expect(layout.rise).toBe(MIN_RISE_MM);
  });
});

describe("the wall's outline", () => {
  it("climbs the stairs from the floor, crosses the landing and comes back down to the floor", () => {
    const layout = layoutWith({});
    const profile = layout.wallProfile;
    expect(profile[0]).toEqual({ y: 0, z: 0 });
    expect(profile[profile.length - 1].z).toBe(0);
    // Nothing below the floor, or past the landing's back edge.
    for (const point of profile) {
      expect(point.z).toBeGreaterThanOrEqual(0);
      expect(point.y).toBeLessThanOrEqual(layout.wallDepth + 1e-9);
    }
    // The landing's top runs from the last riser to its back edge.
    const top = layout.stairs * layout.rise;
    expect(profile).toContainEqual({ y: (layout.stairs - 1) * layout.tread, z: top });
    expect(profile).toContainEqual({ y: layout.wallDepth, z: top });
  });

  it("keeps its back behind every inner corner of the stairs", () => {
    const layout = layoutWith({});
    const profile = layout.wallProfile;
    // The last point is where the back meets the floor; the one before is
    // where it leaves the landing, so the back runs between them.
    const foot = profile[profile.length - 1];
    const head = profile[profile.length - 2];
    const slope = (head.z - foot.z) / (head.y - foot.y);
    // Each inner corner, where a tread meets the riser above it.
    for (let stair = 1; stair < layout.stairs; stair++) {
      const cornerY = stair * layout.tread;
      const cornerZ = stair * layout.rise;
      // The back's height at the corner's y is below the corner.
      if (cornerY >= foot.y) expect(foot.z + slope * (cornerY - foot.y)).toBeLessThan(cornerZ);
    }
  });

  it("still closes on a low wall whose back meets the landing's back edge", () => {
    const layout = layoutWith({ stairs: 2, rise: 10, tread: 10, landingDepth: 10 });
    const profile = layout.wallProfile;
    expect(profile[0]).toEqual({ y: 0, z: 0 });
    expect(profile[profile.length - 1].z).toBe(0);
    for (const point of profile) expect(point.z).toBeGreaterThanOrEqual(0);
  });
});

describe("rows, places and the joins between walls", () => {
  it("names a domino by its row and place", () => {
    const layout = layoutWith({ wallsWide: 3 });
    expect(rowAndPlaceOf(layout, 0)).toEqual({ row: 0, place: 0 });
    expect(rowAndPlaceOf(layout, 75)).toEqual({ row: 0, place: 75 });
    expect(rowAndPlaceOf(layout, 76)).toEqual({ row: 1, place: 0 });
  });

  it("puts the floor row with the bottom wall, and each landing row with its own wall", () => {
    const layout = layoutWith({ wallsHigh: 3 });
    expect(wallUpOfRow(layout, 0)).toBe(0);
    expect(wallUpOfRow(layout, 24)).toBe(0);
    expect(wallUpOfRow(layout, 25)).toBe(1);
    expect(wallUpOfRow(layout, 48)).toBe(1);
    expect(wallUpOfRow(layout, 49)).toBe(2);
    expect(wallUpOfRow(layout, 72)).toBe(2);
    expect(wallFirstRows(layout)).toEqual([0, 25, 49]);
  });

  it("gives each place to the wall its center stands over", () => {
    const layout = layoutWith({ wallsWide: 3 });
    const firstPlaces = wallFirstPlaces(layout, PRO_SETTINGS.wallWidth);
    expect(firstPlaces).toEqual([0, 25, 51]);
    // Every place agrees with its wall's first place.
    for (let place = 0; place < layout.dominoesPerRow; place++) {
      const wall = wallAcrossOfPlace(layout, place, PRO_SETTINGS.wallWidth);
      expect(place).toBeGreaterThanOrEqual(firstPlaces[wall]);
      if (wall + 1 < firstPlaces.length) expect(place).toBeLessThan(firstPlaces[wall + 1]);
      const centerX = dominoCenterX(layout, place);
      expect(centerX).toBeGreaterThanOrEqual(wall * PRO_SETTINGS.wallWidth);
    }
  });
});

describe("other domino sizes", () => {
  it("scales with the dominoes", () => {
    // A mini wall at the same shape, spaced like a pro one.
    const layout = layoutWith({
      dominoLength: 24,
      dominoWidth: 12,
      dominoThickness: 4,
      dominoesPerWall: ((76 / 3) * 24) / 12,
    });
    expect(layout.dominoesPerRow).toBe(51);
    expect(layout.pitch / 12).toBeCloseTo(PRO_SETTINGS.wallWidth / (76 / 3) / 24, 9);
    expect(layout.footprintMinY).toBe(-4);
    expect(layout.dominoesTop).toBeCloseTo(layout.stairs * layout.rise + 24, 9);
  });
});
