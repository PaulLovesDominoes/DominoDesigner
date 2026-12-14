import { describe, expect, it } from "vitest";

import { createDDObject, getDDObjectBounds } from "../object-types/registry";
import type { DDObjectId } from "../object-types/base";
import type { BuildPlaneDDObject } from "../object-types/buildPlane/object-model";
import type { FieldElementDDObject } from "../object-types/fieldElement/object-model";
import {
  allowedBuildPlaneRect,
  childrenExtent,
  MIN_EMPTY_BUILD_PLANE_MM,
  resizedBuildPlane,
} from "./buildPlaneResize";

// ── A plane and fields to put on it ──

/** A build plane of the given size, in mm, shown in metres. */
function makePlane(width: number, height: number): BuildPlaneDDObject {
  return { ...(createDDObject("buildPlane", "DDO-1") as BuildPlaneDDObject), width, height, displayUnit: "m" };
}

/** A field with the given id and boundary rectangle on the build plane, its anchor at its lower-left corner. */
function makeField(id: DDObjectId, x: number, y: number, width: number, height: number): FieldElementDDObject {
  return {
    ...(createDDObject("fieldElement", id) as FieldElementDDObject),
    position: { x, y },
    anchorX: x,
    anchorY: y,
    width,
    height,
  };
}

describe("childrenExtent", () => {
  it("is null with nothing on the plane", () => {
    expect(childrenExtent([])).toBeNull();
  });

  it("is the smallest rectangle holding every element", () => {
    const fields = [makeField("DDO-2", 100, 200, 300, 400), makeField("DDO-3", 500, 50, 100, 100)];
    expect(childrenExtent(fields)).toEqual({ x: 100, y: 50, width: 500, height: 550 });
  });
});

describe("allowedBuildPlaneRect", () => {
  const field = makeField("DDO-2", 100, 100, 200, 200);

  it("lets the plane grow freely", () => {
    const requested = { x: -500, y: -300, width: 2000, height: 1500 };
    expect(allowedBuildPlaneRect(requested, [field])).toEqual(requested);
  });

  it("never shrinks the plane through an element", () => {
    // Dragged in from the east past the field's right edge, and from the south past its bottom.
    expect(allowedBuildPlaneRect({ x: 0, y: 150, width: 250, height: 850 }, [field])).toEqual({
      x: 0,
      y: 100,
      width: 300,
      height: 900,
    });
  });

  it("keeps an empty plane from collapsing, stopping whichever edge moved", () => {
    // The east edge dragged in to nearly nothing: the west edge stays put.
    expect(allowedBuildPlaneRect({ x: 0, y: 0, width: 1, height: 1000 }, [])).toEqual({
      x: 0,
      y: 0,
      width: MIN_EMPTY_BUILD_PLANE_MM,
      height: 1000,
    });
    // The south edge dragged up to nearly the top: the top edge stays put.
    expect(allowedBuildPlaneRect({ x: 0, y: 999, width: 1000, height: 1 }, [])).toEqual({
      x: 0,
      y: 1000 - MIN_EMPTY_BUILD_PLANE_MM,
      width: 1000,
      height: MIN_EMPTY_BUILD_PLANE_MM,
    });
  });
});

describe("resizedBuildPlane", () => {
  const plane = makePlane(1000, 1000);
  const field = makeField("DDO-2", 100, 100, 200, 200);

  it("grows to the east and north without moving anything", () => {
    const resize = resizedBuildPlane(plane, [field], { x: 0, y: 0, width: 1500, height: 1200 });
    expect(resize.shift).toEqual({ x: 0, y: 0 });
    expect(resize.movedChildren).toEqual([]);
    expect(resize.plane.width).toBe(1500);
    expect(resize.plane.height).toBe(1200);
  });

  it("works out the size shown in Properties again, in the plane's unit", () => {
    const resize = resizedBuildPlane(plane, [field], { x: 0, y: 0, width: 1500, height: 1200 });
    expect(resize.plane.displayUnit).toBe("m");
    expect(resize.plane.displayWidth).toBe(1.5);
    expect(resize.plane.displayHeight).toBe(1.2);
  });

  it("grows to the west and south by moving every element the other way", () => {
    const resize = resizedBuildPlane(plane, [field], { x: -300, y: -50, width: 1300, height: 1050 });
    expect(resize.shift).toEqual({ x: 300, y: 50 });
    expect(resize.plane.width).toBe(1300);
    expect(resize.plane.height).toBe(1050);

    expect(resize.movedChildren).toHaveLength(1);
    const moved = resize.movedChildren[0] as FieldElementDDObject;
    // Same size, further from the corner by the shift.
    expect(getDDObjectBounds(moved)).toEqual({ x: 400, y: 150, width: 200, height: 200 });
    // The anchor moves with it, which is what keeps its colors and picture attached.
    expect(moved.anchorX).toBe(field.anchorX + 300);
    expect(moved.anchorY).toBe(field.anchorY + 50);
  });

  it("shrinks from the west only as far as the nearest element", () => {
    const resize = resizedBuildPlane(plane, [field], { x: 500, y: 0, width: 500, height: 1000 });
    // Stopped at the field's left edge, which becomes the plane's.
    expect(resize.shift).toEqual({ x: -100, y: 0 });
    expect(resize.plane.width).toBe(900);
    expect(getDDObjectBounds(resize.movedChildren[0])).toEqual({ x: 0, y: 100, width: 200, height: 200 });
  });

  it("leaves the elements it was handed alone", () => {
    resizedBuildPlane(plane, [field], { x: -300, y: -50, width: 1300, height: 1050 });
    expect(field.position).toEqual({ x: 100, y: 100 });
    expect(plane.width).toBe(1000);
  });
});
