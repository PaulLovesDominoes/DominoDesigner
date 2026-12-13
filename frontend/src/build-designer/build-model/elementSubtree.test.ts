import { describe, expect, it } from "vitest";

import { createDDObject, type DDObject } from "../object-types/registry";
import type { DDObjectId } from "../object-types/base";
import type { BuildPlaneDDObject } from "../object-types/buildPlane/object-model";
import type { FieldElementDDObject } from "../object-types/fieldElement/object-model";
import type { DominoColorsByCell } from "../dominoes/colorMemory";
import { createEmptyBuildModel, type BuildModel } from "./object-model";
import {
  buildModelForElement,
  importedTopLevelIds,
  mergeElements,
  newBuildModelHolding,
} from "./elementSubtree";

// ── Builds to take elements from and add them to ──

/** A field with the given id, name and boundary rectangle on the build plane. */
function makeField(id: DDObjectId, name: string, x: number, y: number, width: number, height: number) {
  return {
    ...(createDDObject("fieldElement", id) as FieldElementDDObject),
    name,
    position: { x, y },
    width,
    height,
  };
}

/** A color map with the given colors under the given cell ids. */
function colorsOf(colorByCellId: Record<number, number>): DominoColorsByCell {
  return new Map(Object.entries(colorByCellId).map(([cellId, color]) => [Number(cellId), color]));
}

/** A build: an empty one with the fields put on its build plane, and colors for some of them. */
function makeBuild(
  fields: FieldElementDDObject[],
  dominoColors: BuildModel["dominoColors"] = {},
): BuildModel {
  const empty = createEmptyBuildModel();
  const plane = empty.ddObjects[empty.rootId] as BuildPlaneDDObject;
  const ddObjects: Record<DDObjectId, DDObject> = {
    [plane.id]: { ...plane, children: fields.map((field) => field.id) },
  };
  for (const field of fields) ddObjects[field.id] = field;
  return { ...empty, ddObjects, dominoColors };
}

/** The part of a build mergeElements reads, with its counter one past its highest id. */
function mergeTargetOf(build: BuildModel, nextDDObjectNumber: number) {
  return { ddObjects: build.ddObjects, rootId: build.rootId, nextDDObjectNumber };
}

// ── Exporting one element ──

describe("buildModelForElement", () => {
  const fieldA = makeField("DDO-2", "Field A", 0, 0, 100, 100);
  const fieldB = makeField("DDO-3", "Field B", 200, 0, 100, 100);
  const build = makeBuild([fieldA, fieldB], {
    "DDO-2": colorsOf({ 1: 4 }),
    "DDO-3": colorsOf({ 2: 5 }),
  });

  it("holds only the element and its colors, the element as root", () => {
    const exported = buildModelForElement(build, "DDO-3");
    expect(exported.rootId).toBe("DDO-3");
    expect(exported.ddObjects).toEqual({ "DDO-3": fieldB });
    expect(exported.dominoColors).toEqual({ "DDO-3": colorsOf({ 2: 5 }) });
  });

  it("is a new document, keeping the build's designer", () => {
    const exported = buildModelForElement(build, "DDO-3");
    expect(exported.description.id).not.toBe(build.description.id);
    expect(exported.description.designer).toEqual(build.description.designer);
  });
});

// ── Adding elements to a build ──

describe("mergeElements", () => {
  // The build on screen: a 1500 mm plane holding one field, DDO-2.
  const target = makeBuild([makeField("DDO-2", "Already here", 0, 0, 100, 100)]);
  // An incoming build whose fields are numbered from DDO-2 as well.
  const incoming = makeBuild(
    [makeField("DDO-2", "Incoming A", 10, 20, 100, 100), makeField("DDO-3", "Incoming B", 400, 300, 50, 50)],
    { "DDO-3": colorsOf({ 7: 1, 8: 2 }) },
  );
  const topLevelIds = importedTopLevelIds(incoming, "build");
  const merged = mergeElements(mergeTargetOf(target, 3), incoming, topLevelIds);

  it("gives every added element a new id, numbered on from the build's counter", () => {
    expect(merged.addedDDObjects.map((d) => d.id)).toEqual(["DDO-3", "DDO-4"]);
    expect(merged.addedDDObjects.map((d) => d.name)).toEqual(["Incoming A", "Incoming B"]);
    expect(merged.nextDDObjectNumber).toBe(5);
  });

  it("keeps what was already there, and lists the new elements after it", () => {
    expect(merged.ddObjects["DDO-2"].name).toBe("Already here");
    expect((merged.rootAfter as BuildPlaneDDObject).children).toEqual(["DDO-2", "DDO-3", "DDO-4"]);
    expect(merged.ddObjects[target.rootId]).toBe(merged.rootAfter);
    expect(merged.rootBefore).toBe(target.ddObjects[target.rootId]);
  });

  it("keeps each element where it was", () => {
    expect((merged.ddObjects["DDO-4"] as FieldElementDDObject).position).toEqual({ x: 400, y: 300 });
  });

  it("files the colors under the new ids, unchanged", () => {
    expect(merged.dominoColors).toEqual({ "DDO-4": colorsOf({ 7: 1, 8: 2 }) });
  });

  it("leaves a plane that already holds them its size", () => {
    expect(merged.rootAfter).toMatchObject({ width: 1500, height: 1500 });
  });

  it("grows the plane to hold them, keeping its display values in step", () => {
    const farField = makeBuild([makeField("DDO-2", "Far", 1800, 100, 400, 2000)]);
    const grown = mergeElements(mergeTargetOf(target, 3), farField, ["DDO-2"]).rootAfter as BuildPlaneDDObject;
    expect(grown.width).toBe(2200);
    expect(grown.height).toBe(2100);
    expect(grown.displayWidth).toBe(2.2);
    expect(grown.displayHeight).toBe(2.1);
  });

  it("adds a single element file's element", () => {
    const elementFile = buildModelForElement(incoming, "DDO-3");
    const added = mergeElements(mergeTargetOf(target, 3), elementFile, importedTopLevelIds(elementFile, "element"));
    expect(added.addedDDObjects.map((d) => [d.id, d.name])).toEqual([["DDO-3", "Incoming B"]]);
    expect(added.dominoColors).toEqual({ "DDO-3": colorsOf({ 7: 1, 8: 2 }) });
  });
});

describe("newBuildModelHolding", () => {
  it("is a new build holding just the element, its plane grown to fit", () => {
    const elementFile = buildModelForElement(makeBuild([makeField("DDO-5", "Big", 0, 0, 3000, 100)]), "DDO-5");
    const build = newBuildModelHolding(elementFile, ["DDO-5"]);
    const plane = build.ddObjects[build.rootId] as BuildPlaneDDObject;
    expect(plane.children).toEqual(["DDO-2"]);
    expect(plane.width).toBe(3000);
    expect(build.ddObjects["DDO-2"].name).toBe("Big");
    // The build is named after the element it holds.
    expect(plane.name).toBe("Big");
  });
});
