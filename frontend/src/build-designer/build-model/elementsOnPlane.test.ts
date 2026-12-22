import { describe, expect, it } from "vitest";

import { createDDObject, type DDObject } from "../object-types/registry";
import type { DDObjectId } from "../object-types/base";
import type { BuildPlaneDDObject } from "../object-types/buildPlane/object-model";
import type { FieldElementDDObject } from "../object-types/fieldElement/object-model";
import { countElementsEditTookOffPlane } from "./elementsOnPlane";

const PLANE_ID = "DDO-1";

/** A build plane of the given size in mm, holding the given elements. */
function makePlane(width: number, height: number, children: DDObjectId[]): BuildPlaneDDObject {
  return { ...(createDDObject("buildPlane", PLANE_ID) as BuildPlaneDDObject), width, height, children };
}

/** A field with the given id and boundary rectangle on the build plane. */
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

/** The store's id-to-element table for these elements. */
function table(...ddObjects: DDObject[]): Record<DDObjectId, DDObject> {
  return Object.fromEntries(ddObjects.map((ddObject) => [ddObject.id, ddObject]));
}

describe("countElementsEditTookOffPlane", () => {
  const plane = makePlane(1000, 1000, ["DDO-2", "DDO-3"]);
  const field = makeField("DDO-2", 100, 100, 200, 200);
  const other = makeField("DDO-3", 600, 600, 300, 300);

  it("is zero for an edit that keeps the element on the plane", () => {
    const grown = { ...field, width: 400 };
    expect(countElementsEditTookOffPlane(table(plane, grown, other), PLANE_ID, field.id, field)).toBe(0);
  });

  it("counts an element grown past the plane's edge", () => {
    const tooWide = { ...field, width: 1000 };
    expect(countElementsEditTookOffPlane(table(plane, tooWide, other), PLANE_ID, field.id, field)).toBe(1);
  });

  it("doesn't count an element that was already off the plane when the dialog opened", () => {
    const alreadyOff = makeField("DDO-2", 900, 100, 200, 200);
    const renamed = { ...alreadyOff, name: "Renamed" };
    expect(countElementsEditTookOffPlane(table(plane, renamed, other), PLANE_ID, field.id, alreadyOff)).toBe(0);
  });

  it("counts every element a smaller build plane leaves hanging off it", () => {
    const shrunk = { ...plane, width: 500, height: 500 };
    // The field still fits; the other element, out at 600, doesn't.
    expect(countElementsEditTookOffPlane(table(shrunk, field, other), PLANE_ID, PLANE_ID, plane)).toBe(1);
    const tiny = { ...plane, width: 50, height: 50 };
    expect(countElementsEditTookOffPlane(table(tiny, field, other), PLANE_ID, PLANE_ID, plane)).toBe(2);
  });
});
