import { describe, expect, it } from "vitest";

import {
  applyDDObjectBounds,
  coloringPlaneStandsOffBuildPlane,
  createDDObject,
  getColoringPlane,
  getDDObjectBounds,
  getDDObjectCreateByDrag,
  getDominoCellId,
  getDominoColorStorage,
  getDominoIndexAt,
  getDominoOrientation,
  getDominoRowCol,
  getElementStorage,
  getResizeHandles,
} from "../registry";
import type { DominoColorsByCell } from "../../dominoes/colorMemory";
import { ORIENTATION } from "../../dominoes/object-model";
import { DEFAULT_FORM_FACTOR_ID, getFormFactorSize } from "../../../form-factors/registry";
import { placeFallWallDominoes } from "./modeller";
import { fallWallLayout, fallWallWithFormFactor, type FallWallDDObject } from "./object-model";

// These tests go through the registry wherever they can, since that is the
// contract the rest of the app uses.

/** A default fall wall placed well inside a build plane. */
function fallWall(changes: Partial<FallWallDDObject> = {}): FallWallDDObject {
  return {
    ...(createDDObject("fallWall", "DDO-2") as FallWallDDObject),
    position: { x: 500, y: 300 },
    ...changes,
  };
}

const PLANE = { x: 0, y: 0, width: 10000, height: 10000 };
const PRO = getFormFactorSize(DEFAULT_FORM_FACTOR_ID);

describe("a fall wall on the build plane", () => {
  it("covers its footprint, from the front of the floor row to the back of the walls", () => {
    const wall = fallWall();
    const layout = fallWallLayout(wall);
    const bounds = getDDObjectBounds(wall)!;
    // One pro wall's row fits within the wall, so the footprint is as wide as it.
    expect(bounds.x).toBe(500);
    expect(bounds.width).toBeCloseTo(wall.wallWidth, 9);
    expect(bounds.y).toBe(300 - PRO.thickness);
    expect(bounds.height).toBeCloseTo(PRO.thickness + layout.wallDepth, 9);
  });

  it("is colored on an upright plane across the front of the floor row", () => {
    const wall = fallWall({ wallsWide: 2, wallsHigh: 2 });
    const layout = fallWallLayout(wall);
    expect(coloringPlaneStandsOffBuildPlane(wall)).toBe(true);
    const plane = getColoringPlane(wall)!;
    expect(plane.across).toEqual({ x: 1, y: 0, z: 0 });
    expect(plane.up).toEqual({ x: 0, y: 0, z: 1 });
    expect(plane.origin).toEqual({ x: 500 + layout.dominoesLeft, y: 300 - PRO.thickness, z: 0 });
    expect(plane.width).toBeCloseTo(layout.dominoesRight - layout.dominoesLeft, 9);
    expect(plane.height).toBeCloseTo(layout.dominoesTop, 9);
  });

  it("offers only its east and west resize handles", () => {
    expect(getResizeHandles(fallWall())).toEqual(["e", "w"]);
  });
});

describe("a fall wall's dominoes as laid out", () => {
  it("stand on the stairs, turned to fall toward the front", () => {
    const wall = fallWall({ wallsWide: 3, wallsHigh: 2 });
    const layout = fallWallLayout(wall);
    const bounds = getDDObjectBounds(wall)!;
    const data = placeFallWallDominoes(wall);
    expect(getDominoOrientation(wall)).toBe(ORIENTATION.STANDING);
    expect(data.count).toBe(layout.dominoCount);
    // Every domino, row by row.
    for (let i = 0; i < data.count; i++) {
      const row = Math.floor(i / layout.dominoesPerRow);
      expect(data.directions[2 * i]).toBe(0);
      expect(data.directions[2 * i + 1]).toBe(-1);
      // Raised onto its row's tread.
      expect(data.positions[3 * i + 2]).toBeCloseTo(row * layout.rise, 3);
      // Inside the footprint, measured from its corner.
      expect(data.positions[3 * i]).toBeGreaterThan(0);
      expect(data.positions[3 * i]).toBeLessThan(bounds.width);
      expect(data.positions[3 * i + 1]).toBeGreaterThan(0);
      expect(data.positions[3 * i + 1]).toBeLessThan(bounds.height);
    }
    // The floor row's front is the footprint's front.
    expect(data.positions[1] - PRO.thickness / 2).toBeCloseTo(0, 3);
  });
});

describe("moving and resizing a fall wall", () => {
  it("moves the whole assembly", () => {
    const wall = fallWall();
    const bounds = getDDObjectBounds(wall)!;
    const patch = applyDDObjectBounds(wall, { ...bounds, x: bounds.x + 100, y: bounds.y - 50 });
    expect(patch).toEqual({ position: { x: 600, y: 250 } });
  });

  it("adds and takes away whole walls from the east handle, keeping the left end", () => {
    const wall = fallWall();
    const bounds = getDDObjectBounds(wall)!;
    // Dragged a little over two walls' width wide.
    expect(applyDDObjectBounds(wall, { ...bounds, width: 2.3 * wall.wallWidth }, "e")).toEqual({ wallsWide: 2 });
    // Never fewer than one.
    expect(applyDDObjectBounds(wall, { ...bounds, width: 10 }, "e")).toEqual({ wallsWide: 1 });
  });

  it("keeps the right end from the west handle", () => {
    const wall = fallWall({ wallsWide: 3 });
    const bounds = getDDObjectBounds(wall)!;
    const patch = applyDDObjectBounds(
      wall,
      { ...bounds, x: bounds.x + wall.wallWidth, width: bounds.width - wall.wallWidth },
      "w",
    ) as Partial<FallWallDDObject>;
    expect(patch.wallsWide).toBe(2);
    const narrowed = { ...wall, ...patch };
    expect(narrowed.position.x + 2 * wall.wallWidth).toBeCloseTo(wall.position.x + 3 * wall.wallWidth, 9);
    expect(narrowed.position.y).toBe(wall.position.y);
  });
});

describe("drawing a fall wall", () => {
  const create = getDDObjectCreateByDrag("fallWall")!.create;
  const context = { formFactor: DEFAULT_FORM_FACTOR_ID, planeBounds: PLANE };

  it("rounds the drag's width to whole walls, starting at the press", () => {
    const wallWidth = fallWall().wallWidth;
    const patch = create(
      { start: { x: 1000, y: 2000 }, end: { x: 1000 + 2.6 * wallWidth, y: 2500 } },
      context,
    ) as Partial<FallWallDDObject>;
    expect(patch.wallsWide).toBe(3);
    const wall = fallWall(patch);
    const bounds = getDDObjectBounds(wall)!;
    expect(bounds.x).toBeCloseTo(1000, 9);
    expect(bounds.y).toBeCloseTo(2000, 9);
  });

  it("goes leftward from the press when dragged leftward", () => {
    const patch = create({ start: { x: 5000, y: 2000 }, end: { x: 4000, y: 2000 } }, context) as Partial<FallWallDDObject>;
    const bounds = getDDObjectBounds(fallWall(patch))!;
    expect(bounds.x + bounds.width).toBeCloseTo(5000, 9);
  });

  it("makes at least one wall, and moves it back onto the plane", () => {
    const patch = create({ start: { x: 9990, y: 9990 }, end: { x: 9990, y: 9990 } }, context) as Partial<FallWallDDObject>;
    expect(patch.wallsWide).toBe(1);
    const bounds = getDDObjectBounds(fallWall(patch))!;
    expect(bounds.x + bounds.width).toBeCloseTo(PLANE.width, 9);
    expect(bounds.y + bounds.height).toBeCloseTo(PLANE.height, 9);
  });

  it("takes walls off to fit a narrow plane, and refuses a plane too small for one", () => {
    const wallWidth = fallWall().wallWidth;
    const narrowPlane = { x: 0, y: 0, width: 2.5 * wallWidth, height: 10000 };
    const patch = create(
      { start: { x: 0, y: 0 }, end: { x: 5 * wallWidth, y: 0 } },
      { ...context, planeBounds: narrowPlane },
    ) as Partial<FallWallDDObject>;
    expect(patch.wallsWide).toBe(2);
    const tinyPlane = { x: 0, y: 0, width: 100, height: 100 };
    expect(create({ start: { x: 0, y: 0 }, end: { x: 50, y: 0 } }, { ...context, planeBounds: tinyPlane })).toBeUndefined();
  });
});

describe("a fall wall's dominoes", () => {
  it("are named by row up the stairs and place from the left", () => {
    const wall = fallWall({ wallsWide: 3 });
    const layout = fallWallLayout(wall);
    const rowColOf = getDominoRowCol(wall)!;
    const indexAt = getDominoIndexAt(wall)!;
    expect(rowColOf(layout.dominoesPerRow + 2)).toEqual({ row: 1, col: 2 });
    expect(indexAt(1, 2)).toBe(layout.dominoesPerRow + 2);
    expect(indexAt(layout.rowCount, 0)).toBeUndefined();
    expect(indexAt(0, layout.dominoesPerRow)).toBeUndefined();
    expect(indexAt(0, -1)).toBeUndefined();
  });

  it("keep their names when walls are added", () => {
    const narrow = fallWall({ wallsWide: 1 });
    const wide = fallWall({ wallsWide: 2 });
    const narrowCellId = getDominoCellId(narrow)!;
    const wideCellId = getDominoCellId(wide)!;
    // The second row's first domino is named the same either way.
    expect(narrowCellId(fallWallLayout(narrow).dominoesPerRow)).toBe(wideCellId(fallWallLayout(wide).dominoesPerRow));
  });

  it("are saved one run per row and read back exactly as written", () => {
    const wall = fallWall({ wallWidth: 100, dominoesPerWall: 3, stairs: 2 });
    const storage = getDominoColorStorage(wall)!;
    expect(storage.dimensionNames).toEqual(["row", "domino"]);
    const written = [
      { dimensionsIndex: [0, 0], colors: [1, 0, 2] },
      { dimensionsIndex: [1, 0], colors: [0, 3, 0] },
      { dimensionsIndex: [2, 0], colors: [4, 4, 4] },
    ];
    const colorByCell: DominoColorsByCell = new Map();
    for (const run of written) storage.writeColorRun(colorByCell, run.dimensionsIndex, run.colors, run.colors.length);
    const read: typeof written = [];
    storage.readColorRuns(colorByCell, (dimensionsIndex, colors, count) => {
      read.push({ dimensionsIndex: Array.from(dimensionsIndex), colors: Array.from(colors.subarray(0, count)) });
    });
    expect(read).toEqual(written);
  });
});

describe("a fall wall's properties", () => {
  it("are saved and read back exactly", () => {
    const wall = fallWall({ wallsWide: 3, wallsHigh: 2, stairs: 20, displayUnit: "mm" });
    const storage = getElementStorage("fallWall");
    const read = storage.readPropertyFields(JSON.parse(JSON.stringify(storage.writePropertyFields(wall))), {
      id: wall.id,
      name: wall.name,
    });
    expect(read).toEqual(wall);
  });

  it("start a pro wall at 25⅓ dominoes a wall, so three walls hold 76", () => {
    const wall = fallWall({ wallsWide: 3 });
    expect(wall.dominoesPerWall).toBeCloseTo(76 / 3, 9);
    expect(fallWallLayout(wall).dominoesPerRow).toBe(76);
  });

  it("start another size spaced like pro, with stairs to suit its dominoes", () => {
    const mini = fallWallWithFormFactor(fallWall({ wallsHigh: 2 }), "dd:mini");
    const miniSize = getFormFactorSize("dd:mini");
    const proLayout = fallWallLayout(fallWall());
    const miniLayout = fallWallLayout(mini);
    expect(mini.wallsHigh).toBe(2);
    expect(miniLayout.pitch / miniSize.width).toBeCloseTo(proLayout.pitch / PRO.width, 9);
    expect(mini.rise / miniSize.length).toBeCloseTo(proLayout.rise / PRO.length, 9);
    expect(mini.tread / miniSize.thickness).toBeCloseTo(proLayout.tread / PRO.thickness, 9);
  });
});
