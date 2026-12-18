import { describe, expect, it } from "vitest";

import { createDDObject, type DDObject } from "../object-types/registry";
import type { DDObjectId } from "../object-types/base";
import type { BuildPlaneDDObject } from "../object-types/buildPlane/object-model";
import type { FieldElementDDObject } from "../object-types/fieldElement/object-model";
import { createEmptyBuildModel, type BuildModel } from "./object-model";
import { buildModelForElement, mergeElements } from "./elementSubtree";
import {
  buildModelForExport,
  describeElementOrigin,
  withOriginsFromFile,
  type ElementOrigin,
} from "./elementOrigin";

// ── A build to export and import ──

/** A field with the given id and name. */
function makeField(id: DDObjectId, name: string, origin?: ElementOrigin): FieldElementDDObject {
  const field = { ...(createDDObject("fieldElement", id) as FieldElementDDObject), name };
  return origin ? { ...field, origin } : field;
}

/** A build named "Logo wall", by `designer`, holding the given fields. */
function makeBuild(fields: FieldElementDDObject[], designer = ""): BuildModel {
  const empty = createEmptyBuildModel();
  const plane = empty.ddObjects[empty.rootId] as BuildPlaneDDObject;
  const ddObjects: Record<DDObjectId, DDObject> = {
    [plane.id]: { ...plane, name: "Logo wall", children: fields.map((field) => field.id) },
  };
  for (const field of fields) ddObjects[field.id] = field;
  return {
    ...empty,
    description: { ...empty.description, updated: "2026-12-03T09:41:07.000Z", designer: { providedName: designer } },
    ddObjects,
  };
}

/** An origin as another builder's file would carry it. */
const spiralOrigin: ElementOrigin = {
  designId: "DDp2t5y7u9s3ef",
  elementId: "DDO-7",
  elementName: "Spiral",
  buildName: "Maryland Domino Day",
  designer: "Someone Else",
  date: "2026-11-20T10:00:00.000Z",
};

// ── Exporting ──

describe("buildModelForExport", () => {
  it("fills an empty designer name with Your Name, and keeps one that is given", () => {
    expect(buildModelForExport(makeBuild([]), "Paul").description.designer.providedName).toBe("Paul");
    expect(buildModelForExport(makeBuild([], "Someone Else"), "Paul").description.designer.providedName).toBe(
      "Someone Else",
    );
  });

  it("credits each element without an origin to Your Name, naming this build — even someone else's", () => {
    const build = makeBuild([makeField("DDO-2", "Border")], "Someone Else");
    const exported = buildModelForExport(build, "Paul");
    expect(exported.ddObjects["DDO-2"].origin).toEqual({
      designId: build.description.id,
      elementId: "DDO-2",
      elementName: "Border",
      buildName: "Logo wall",
      designer: "Paul",
      date: "2026-12-03T09:41:07.000Z",
    });
  });

  it("gives the build plane no origin, and keeps an origin an element already has", () => {
    const exported = buildModelForExport(makeBuild([makeField("DDO-2", "Spiral", spiralOrigin)]), "Paul");
    expect(exported.ddObjects["DDO-1"].origin).toBeUndefined();
    expect(exported.ddObjects["DDO-2"].origin).toEqual(spiralOrigin);
  });

  it("leaves the build it was given unchanged", () => {
    const build = makeBuild([makeField("DDO-2", "Border")]);
    buildModelForExport(build, "Paul");
    expect(build.ddObjects["DDO-2"].origin).toBeUndefined();
    expect(build.description.designer.providedName).toBe("");
  });

  it("puts the origin into a single element's file, naming the build it was made in", () => {
    const build = makeBuild([makeField("DDO-2", "Border")]);
    const elementFile = buildModelForElement(buildModelForExport(build, "Paul"), "DDO-2");
    expect(elementFile.ddObjects["DDO-2"].origin).toMatchObject({
      designId: build.description.id,
      buildName: "Logo wall",
      designer: "Paul",
    });
  });
});

// ── Importing ──

describe("withOriginsFromFile", () => {
  it("credits elements from a file older than origins to the file's own build, and leaves its build plane", () => {
    const file = makeBuild([makeField("DDO-2", "Border")], "Someone Else");
    const read = withOriginsFromFile(file, "build");
    expect(read.ddObjects["DDO-1"].origin).toBeUndefined();
    expect(read.ddObjects["DDO-2"].origin).toEqual({
      designId: file.description.id,
      elementId: "DDO-2",
      elementName: "Border",
      buildName: "Logo wall",
      designer: "Someone Else",
      date: "2026-12-03T09:41:07.000Z",
    });
  });

  it("credits an element file's own element, its root", () => {
    const elementFile = buildModelForElement(makeBuild([makeField("DDO-2", "Border")]), "DDO-2");
    expect(withOriginsFromFile(elementFile, "element").ddObjects["DDO-2"].origin).toMatchObject({
      elementId: "DDO-2",
      elementName: "Border",
    });
  });

  it("keeps the origin an element arrives with", () => {
    const file = makeBuild([makeField("DDO-2", "Spiral", spiralOrigin)]);
    expect(withOriginsFromFile(file, "build").ddObjects["DDO-2"].origin).toEqual(spiralOrigin);
  });
});

describe("mergeElements", () => {
  it("carries an origin across to the element's new id", () => {
    const target = makeBuild([makeField("DDO-2", "Border")]);
    const incoming = makeBuild([makeField("DDO-2", "Spiral", spiralOrigin)]);
    const merged = mergeElements(
      { ddObjects: target.ddObjects, rootId: target.rootId, nextDDObjectNumber: 3 },
      incoming,
      ["DDO-2"],
    );
    expect(merged.ddObjects["DDO-3"].origin).toEqual(spiralOrigin);
  });
});

// ── Showing ──

describe("describeElementOrigin", () => {
  it("names the element, its build, its maker and the date", () => {
    expect(describeElementOrigin(spiralOrigin)).toMatch(
      /^From “Spiral” in “Maryland Domino Day” by Someone Else, .*2026$/,
    );
  });

  it("leaves out a build name or designer the origin doesn't record", () => {
    expect(describeElementOrigin({ ...spiralOrigin, buildName: "", designer: "" })).toMatch(/^From “Spiral”, .*2026$/);
  });
});
