import { describe, expect, it } from "vitest";

import {
  applyDDObjectBounds,
  createDDObject,
  getDDObjectBounds,
  getDDObjectCreateByDrag,
  getDominoCellId,
  getDominoColorStorage,
  getDominoIndexAt,
  getDominoRowCol,
  getElementStorage,
} from "../registry";
import type { DominoColorsByCell } from "../../dominoes/colorMemory";
import { HIDDEN_COLOR_FLAG } from "../../dominoes/object-model";
import { DEFAULT_FORM_FACTOR_ID } from "../../../form-factors/registry";
import type { Bounds } from "../../../types";
import type { ResizeHandleId } from "../../canvas/resizeHandles";
import { fittingCircleCount, layoutCircleField } from "./layout";
import { circleLayoutSettings, normalizeCircleField, type CircleFieldDDObject } from "./object-model";

// These tests go through the registry wherever they can, since that is the
// contract the rest of the app uses.

/** A circle field centered well inside a build plane, with its radius on its dominoes. */
function circleField(changes: Partial<CircleFieldDDObject> = {}): CircleFieldDDObject {
  return normalizeCircleField({
    ...(createDDObject("circleField", "DDO-2") as CircleFieldDDObject),
    center: { x: 1000, y: 1000 },
    ...changes,
  });
}

/** A build plane big enough to hold everything below. */
const PLANE = { x: 0, y: 0, width: 2000, height: 2000 };

/** How many dominoes the field has, from its layout. */
const dominoCountOf = (field: CircleFieldDDObject) =>
  layoutCircleField(circleLayoutSettings(field)).dominoCount;

describe("a circle field's dominoes are named", () => {
  it("by circle, innermost first, and place round it from the trigger line", () => {
    const field = circleField({ triggerMethod: "dominoTrigger", circleCount: 3 });
    const rowColOf = getDominoRowCol(field)!;
    // The trigger's seven are circle 0, so row 0; then the 8 (row -1) and 12 (row -2).
    expect(rowColOf(0)).toEqual({ row: -0, col: 0 });
    expect(rowColOf(6)).toEqual({ row: -0, col: 6 });
    expect(rowColOf(7)).toEqual({ row: -1, col: 0 });
    expect(rowColOf(7 + 8)).toEqual({ row: -2, col: 0 });
    expect(rowColOf(7 + 8 + 11)).toEqual({ row: -2, col: 11 });
  });

  it("with the circle of 8 as circle 1 whatever the trigger", () => {
    const field = circleField({ triggerMethod: "lever", circleCount: 2 });
    expect(getDominoRowCol(field)!(0)).toEqual({ row: -1, col: 0 });
  });

  it("so that the index and the row and column undo each other", () => {
    const field = circleField({ circleCount: 4, dominoesAddedPerCircle: 6 });
    const rowColOf = getDominoRowCol(field)!;
    const indexAt = getDominoIndexAt(field)!;
    // Check every domino in the field.
    for (let flatIndex = 0; flatIndex < dominoCountOf(field); flatIndex++) {
      const { row, col } = rowColOf(flatIndex);
      expect(indexAt(row, col)).toBe(flatIndex);
    }
  });

  it("with a column past either end wrapping round the circle, and a row that is no circle refused", () => {
    const field = circleField({ triggerMethod: "lever", circleCount: 2 });
    const indexAt = getDominoIndexAt(field)!;
    // Circle 1 is the 8, at flat indices 0 to 7.
    expect(indexAt(-1, 8)).toBe(0);
    expect(indexAt(-1, -1)).toBe(7);
    expect(indexAt(-1, 17)).toBe(1);
    expect(indexAt(0, 0)).toBeUndefined();
    expect(indexAt(-3, 0)).toBeUndefined();
  });
});

describe("a circle field's colors", () => {
  it("stay on their dominoes when circles are added outside and the spacing changes", () => {
    const before = circleField({ circleCount: 3 });
    const after = circleField({ circleCount: 5, dominoSpacing: before.dominoSpacing * 2 });
    const cellIdBefore = getDominoCellId(before)!;
    const cellIdAfter = getDominoCellId(after)!;
    // The first circles come first in both, so every domino of the smaller
    // field keeps its flat index and so must keep its cell id.
    for (let flatIndex = 0; flatIndex < dominoCountOf(before); flatIndex++) {
      expect(cellIdAfter(flatIndex)).toBe(cellIdBefore(flatIndex));
    }
  });

  it("are saved one run per circle and read back exactly as written", () => {
    const field = circleField({ triggerMethod: "dominoTrigger", circleCount: 2 });
    const storage = getDominoColorStorage(field)!;
    expect(storage.dimensionNames).toEqual(["circle", "domino"]);

    const written = [
      { dimensionsIndex: [0, 0], colors: [1, 0, 2, 0, 0, 0, 3] },
      { dimensionsIndex: [1, 0], colors: [4, 4, 0, HIDDEN_COLOR_FLAG + 5, 0, 0, 0, 6] },
      { dimensionsIndex: [2, 0], colors: [7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 8] },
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

describe("drawing a circle field", () => {
  const createByDrag = getDDObjectCreateByDrag("circleField")!;
  const context = { formFactor: DEFAULT_FORM_FACTOR_ID, planeBounds: PLANE };
  /** The circle field's creation patch for a drag from `start` to `end`. */
  const create = (start: { x: number; y: number }, end: { x: number; y: number }) =>
    createByDrag.create({ start, end }, context) as Partial<CircleFieldDDObject> | undefined;

  it("puts its center at the press and fits as many circles as the drag reaches", () => {
    const patch = create({ x: 600, y: 700 }, { x: 900, y: 700 })!;
    expect(patch.center).toEqual({ x: 600, y: 700 });
    const field = { ...(createDDObject("circleField", "DDO-2") as CircleFieldDDObject), ...patch };
    // Every circle made fits inside the drawn radius, and one more would not.
    const settings = circleLayoutSettings(field);
    expect(field.circleCount).toBe(fittingCircleCount(settings, 300));
    expect(field.outerRadius).toBeLessThanOrEqual(300);
  });

  it("keeps the circle on the build plane", () => {
    // Pressed 100mm from the left edge and dragged far to the right.
    const patch = create({ x: 100, y: 1000 }, { x: 900, y: 1000 })!;
    const field = { ...(createDDObject("circleField", "DDO-2") as CircleFieldDDObject), ...patch };
    expect(getDDObjectBounds(field)!.x).toBeGreaterThanOrEqual(0);
  });

  it("makes nothing from a drag too short for the circle of 8", () => {
    expect(create({ x: 600, y: 700 }, { x: 610, y: 700 })).toBeUndefined();
  });
});

describe("moving and resizing a circle field", () => {
  /** The resize patch for dragging `handle` so its square becomes `bounds`. */
  const resize = (field: CircleFieldDDObject, bounds: Bounds, handle: ResizeHandleId) =>
    applyDDObjectBounds(field, bounds, handle) as Partial<CircleFieldDDObject> | undefined;

  it("moves its center with its square, keeping its size", () => {
    const field = circleField();
    const bounds = getDDObjectBounds(field)!;
    const patch = applyDDObjectBounds(field, { ...bounds, x: bounds.x + 50, y: bounds.y - 20 })!;
    expect(patch).toEqual({ center: { x: 1050, y: 980 } });
  });

  it("takes its radius from the east edge, with the circles fitted inside it", () => {
    const field = circleField({ circleCount: 3 });
    const bounds = getDDObjectBounds(field)!;
    // Drag the east edge out by 200mm: the radius follows the handle exactly.
    const patch = resize(field, { ...bounds, width: bounds.width + 200 }, "e")!;
    expect(patch.outerRadius).toBeCloseTo(field.outerRadius + 200, 9);
    expect(patch.circleCount).toBe(fittingCircleCount(circleLayoutSettings(field), field.outerRadius + 200));
    expect(patch.circleCount).toBeGreaterThan(3);
  });

  it("grows the same from the west and north edges, keeping its center still", () => {
    const field = circleField({ circleCount: 3 });
    const bounds = getDDObjectBounds(field)!;
    // The west edge dragged 200mm further west, and the north edge 200mm further north.
    const fromWest = resize(field, { ...bounds, x: bounds.x - 200, width: bounds.width + 200 }, "w")!;
    const fromNorth = resize(field, { ...bounds, height: bounds.height + 200 }, "n")!;
    expect(fromWest.outerRadius).toBeCloseTo(field.outerRadius + 200, 9);
    expect(fromNorth.outerRadius).toBeCloseTo(field.outerRadius + 200, 9);
    // A resize never moves the center, so the dominoes already laid stay put.
    expect(fromWest.center).toBeUndefined();
    expect(fromNorth.center).toBeUndefined();
  });

  it("takes the average of the two edges a corner handle drags", () => {
    const field = circleField({ circleCount: 3 });
    const bounds = getDDObjectBounds(field)!;
    // The south-west corner dragged 100mm west and 300mm south.
    const patch = resize(
      field,
      { x: bounds.x - 100, y: bounds.y - 300, width: bounds.width + 100, height: bounds.height + 300 },
      "sw",
    )!;
    expect(patch.outerRadius).toBeCloseTo(field.outerRadius + 200, 9);
  });

  it("keeps every circle when the handle sits exactly on the outermost dominoes", () => {
    const field = circleField({ circleCount: 4 });
    expect(fittingCircleCount(circleLayoutSettings(field), field.outerRadius)).toBe(4);
  });

  it("refuses a radius too small for the circle of 8", () => {
    const field = circleField();
    const bounds = getDDObjectBounds(field)!;
    expect(resize(field, { ...bounds, width: 10 }, "e")).toBeUndefined();
  });
});

describe("a circle field in a file", () => {
  it("reads back exactly as it was written", () => {
    const field = circleField({ triggerMethod: "lever", circleCount: 4, dominoesAddedPerCircle: 6 });
    const storage = getElementStorage("circleField");
    const read = storage.readPropertyFields(
      JSON.parse(JSON.stringify(storage.writePropertyFields(field))),
      { id: field.id, name: field.name },
    );
    expect(read).toEqual(field);
  });

  it("refuses a number of dominoes added per circle the element doesn't offer", () => {
    const field = circleField();
    const storage = getElementStorage("circleField");
    const propertyFields = { ...storage.writePropertyFields(field), dominoesAddedPerCircle: 5 };
    expect(() => storage.readPropertyFields(propertyFields, { id: field.id, name: field.name })).toThrow();
  });
});
