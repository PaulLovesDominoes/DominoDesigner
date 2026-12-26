import { describe, expect, it } from "vitest";

import {
  applyDDObjectBounds,
  createDDObject,
  getDDObjectBounds,
  getDDObjectCreateByDrag,
  getDominoCellId,
  getDominoColorStorage,
  getDominoIndexAt,
  getDominoOrientation,
  getDominoRowCol,
  getDominoSurface,
  getElementStorage,
  getResizeHandles,
} from "../registry";
import type { DominoColorsByCell } from "../../dominoes/colorMemory";
import { ORIENTATION } from "../../dominoes/object-model";
import { DEFAULT_FORM_FACTOR_ID } from "../../../form-factors/registry";
import {
  displayLength,
  faceToWorld,
  heckWallLayout,
  heckWallPlacement,
  lengthFromDisplay,
  TRIGGER_BOARD_THICKNESS,
  WALL_BOARD_THICKNESS,
  type HeckWallDDObject,
} from "./object-model";

// These tests go through the registry wherever they can, since that is the
// contract the rest of the app uses.

/** A default heck wall placed well inside a build plane. */
function heckWall(changes: Partial<HeckWallDDObject> = {}): HeckWallDDObject {
  return {
    ...(createDDObject("heckWall", "DDO-2") as HeckWallDDObject),
    position: { x: 500, y: 300 },
    ...changes,
  };
}

const PLANE = { x: 0, y: 0, width: 10000, height: 10000 };

describe("a heck wall on the build plane", () => {
  it("covers its footprint, from the trigger board's front to the board's top back edge", () => {
    const wall = heckWall();
    const bounds = getDDObjectBounds(wall)!;
    const tilt = (wall.tiltDegrees * Math.PI) / 180;
    expect(bounds.x).toBe(500);
    expect(bounds.y).toBe(300);
    expect(bounds.width).toBe(wall.boardWidth);
    expect(bounds.height).toBeCloseTo(
      (wall.floorGap + wall.boardHeight) * Math.sin(tilt) +
        (TRIGGER_BOARD_THICKNESS + WALL_BOARD_THICKNESS) * Math.cos(tilt),
    );
  });

  it("puts the trigger board's bottom front edge on the footprint's front edge", () => {
    const wall = heckWall();
    const [, y] = faceToWorld(heckWallPlacement(wall), 0, 0, TRIGGER_BOARD_THICKNESS);
    expect(y).toBeCloseTo(wall.position.y);
  });

  it("lays its dominoes flat on the face, which leans back toward +Y", () => {
    const wall = heckWall();
    expect(getDominoOrientation(wall)).toBe(ORIENTATION.FLAT);
    const surface = getDominoSurface(wall)!;
    const tilt = (wall.tiltDegrees * Math.PI) / 180;
    expect(surface.across).toEqual({ x: 1, y: 0, z: 0 });
    expect(surface.up.y).toBeCloseTo(Math.sin(tilt));
    expect(surface.up.z).toBeCloseTo(Math.cos(tilt));
    // The face's lower left is on the floor, at the board's left edge.
    expect(surface.origin.x).toBe(wall.position.x);
    expect(surface.origin.z).toBe(0);
    expect(surface.width).toBe(wall.boardWidth);
    expect(surface.height).toBeCloseTo(wall.floorGap + wall.boardHeight);
  });

  it("offers only its east and west resize handles", () => {
    expect(getResizeHandles(heckWall())).toEqual(["e", "w"]);
  });
});

describe("resizing and moving a heck wall", () => {
  it("moves its footprint", () => {
    const wall = heckWall();
    const bounds = getDDObjectBounds(wall)!;
    expect(applyDDObjectBounds(wall, { ...bounds, x: 600, y: 250 })).toEqual({ position: { x: 600, y: 250 } });
  });

  it("takes its board width from the east or west edge, keeping its front edge", () => {
    const wall = heckWall();
    const bounds = getDDObjectBounds(wall)!;
    expect(applyDDObjectBounds(wall, { ...bounds, width: 3000 }, "e")).toEqual({
      position: { x: 500, y: 300 },
      boardWidth: 3000,
    });
    expect(applyDDObjectBounds(wall, { ...bounds, x: 700, width: bounds.width - 200 }, "w")).toEqual({
      position: { x: 700, y: 300 },
      boardWidth: bounds.width - 200,
    });
  });

  it("refuses a board too narrow for any pattern", () => {
    const wall = heckWall();
    const bounds = getDDObjectBounds(wall)!;
    expect(applyDDObjectBounds(wall, { ...bounds, width: 50 }, "e")).toBeUndefined();
  });
});

describe("drawing a heck wall", () => {
  const create = getDDObjectCreateByDrag("heckWall")!.create;
  const context = { formFactor: DEFAULT_FORM_FACTOR_ID, planeBounds: PLANE };

  it("takes its width from the drag and its front edge from the press", () => {
    const patch = create({ start: { x: 1000, y: 2000 }, end: { x: 4000, y: 2500 } }, context) as Partial<HeckWallDDObject>;
    expect(patch.boardWidth).toBe(3000);
    expect(patch.position).toEqual({ x: 1000, y: 2000 });
  });

  it("is moved down to fit when pressed too near the plane's top", () => {
    const patch = create({ start: { x: 1000, y: 9990 }, end: { x: 4000, y: 9990 } }, context) as Partial<HeckWallDDObject>;
    const wall = heckWall(patch);
    const bounds = getDDObjectBounds(wall)!;
    expect(bounds.y + bounds.height).toBeCloseTo(PLANE.height);
  });

  it("refuses a drag too narrow for any pattern", () => {
    expect(create({ start: { x: 1000, y: 2000 }, end: { x: 1050, y: 2000 } }, context)).toBeUndefined();
  });
});

describe("a heck wall's dominoes", () => {
  it("are named by row up the face and place from the left", () => {
    const wall = heckWall();
    const layout = heckWallLayout(wall);
    // The first domino of the second row.
    const flatIndex = layout.dominoesPerOddRow;
    const rowColOf = getDominoRowCol(wall)!;
    const indexAt = getDominoIndexAt(wall)!;
    expect(rowColOf(flatIndex)).toEqual({ row: 1, col: 0 });
    expect(indexAt(1, 0)).toBe(flatIndex);
    expect(indexAt(layout.rowCount, 0)).toBeUndefined();
    expect(indexAt(0, -1)).toBeUndefined();
  });

  it("keep their names when the board is narrowed", () => {
    const wide = heckWall({ fitToBoard: false, rowCount: 4, regularDominoesPerOddRow: 10 });
    const narrow = { ...wide, regularDominoesPerOddRow: 6 };
    // The third row's first four dominoes are the same dominoes in both.
    const wideRowStart = 2 * heckWallLayout(wide).dominoesPerOddRow;
    const narrowRowStart = 2 * heckWallLayout(narrow).dominoesPerOddRow;
    const wideCellId = getDominoCellId(wide)!;
    const narrowCellId = getDominoCellId(narrow)!;
    for (let place = 0; place < 4; place++) {
      expect(narrowCellId(narrowRowStart + place)).toBe(wideCellId(wideRowStart + place));
    }
  });

  it("are saved one run per row and read back exactly as written", () => {
    const wall = heckWall({ fitToBoard: false, rowCount: 2, regularDominoesPerOddRow: 3, oddRowEndSupport: false });
    const storage = getDominoColorStorage(wall)!;
    expect(storage.dimensionNames).toEqual(["row", "domino"]);

    const written = [
      { dimensionsIndex: [0, 0], colors: [1, 0, 2] },
      { dimensionsIndex: [1, 0], colors: [0, 3, 0, 4] },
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

describe("a heck wall's properties", () => {
  it("are saved and read back exactly", () => {
    const wall = heckWall({ fitToBoard: false, rowCount: 12, regularDominoesPerOddRow: 7, displayUnit: "mm" });
    const storage = getElementStorage("heckWall");
    const read = storage.readPropertyFields(JSON.parse(JSON.stringify(storage.writePropertyFields(wall))), {
      id: wall.id,
      name: wall.name,
    });
    expect(read).toEqual(wall);
  });

  it("show a length typed in inches exactly as typed", () => {
    const wall = heckWall({ displayUnit: "in" });
    expect(displayLength(wall, lengthFromDisplay(wall, 1.75))).toBe(1.75);
    expect(displayLength(wall, wall.boardWidth)).toBe(24);
  });

  it("show a dragged-out length without a long tail of digits", () => {
    const wall = heckWall({ displayUnit: "in" });
    // The width reported from a drag on the canvas, which is any number of mm.
    expect(displayLength(wall, lengthFromDisplay(wall, 37.313922))).toBe(37.31);
    // A unit the build plane shows more finely keeps its own precision.
    const metricWall = heckWall({ displayUnit: "m" });
    expect(displayLength(metricWall, 1234.5678)).toBe(1.235);
  });
});
