import { describe, expect, it } from "vitest";

import { createDDObject, getDominoColorStorage, type DDObject } from "../../object-types/registry";
import type { DDObjectId } from "../../object-types/base";
import type { BuildPlaneDDObject } from "../../object-types/buildPlane/object-model";
import type { FieldElementDDObject } from "../../object-types/fieldElement/object-model";
import type { DominoColorsByCell } from "../../dominoes/colorMemory";
import { HIDDEN_COLOR_FLAG } from "../../dominoes/object-model";
import { createEmptyBuildModel, type BuildModel } from "../object-model";
import { buildModelToRecords, colorsRecordFor, recordsToBuildModel } from "./buildRecords";
import { planBuildSave, type SavedBuildBaseline } from "./autosave";

// ── A build to store ──
//
// A build plane holding one field of 3 rows of 4 dominoes, whose rows are -1, 0
// and 1 and dominoes 2 to 5 (see buildModelJson.test.ts's field, the same one):
// negative and positive indexes both.

function makeField(id: DDObjectId = "DDO-2"): FieldElementDDObject {
  return {
    ...(createDDObject("fieldElement", id) as FieldElementDDObject),
    name: "Test field",
    rows: 3,
    dominoesPerRow: 4,
    originRow: 1,
    originDomino: -2,
  };
}

/** A color map for `field`, written row by row through the field's own storage. */
function colorsFor(field: FieldElementDDObject, rows: Record<number, number[]>) {
  const storage = getDominoColorStorage(field)!;
  const colorByCell: DominoColorsByCell = new Map();
  for (const [row, colors] of Object.entries(rows)) {
    storage.writeColorRun(colorByCell, [Number(row), 2], colors, colors.length);
  }
  return colorByCell;
}

function makeBuild(rows: Record<number, number[]>): BuildModel {
  const empty = createEmptyBuildModel();
  const plane = empty.ddObjects[empty.rootId] as BuildPlaneDDObject;
  const field = makeField();
  return {
    ...empty,
    ddObjects: {
      [plane.id]: { ...plane, name: "My build", children: [field.id] },
      [field.id]: field,
    },
    dominoColors: { [field.id]: colorsFor(field, rows) },
    activeColorIds: [3, 4, 9],
  };
}

// ── Records ──

describe("buildModelToRecords and recordsToBuildModel", () => {
  // A hidden domino keeps the color under it: this copy is the app's own.
  const build = makeBuild({ [-1]: [3, 0, 0, 4], 1: [0, HIDDEN_COLOR_FLAG + 5, 6, 0] });

  it("give back the same build", () => {
    const readBack = recordsToBuildModel(buildModelToRecords(build));
    expect(readBack.description).toEqual(build.description);
    expect(readBack.rootId).toBe(build.rootId);
    expect(readBack.ddObjects).toEqual(build.ddObjects);
    expect(readBack.dominoColors).toEqual(build.dominoColors);
    expect(readBack.activeColorIds).toEqual(build.activeColorIds);
  });

  it("read a build stored with every color active, or before builds had active colors, as all", () => {
    const records = buildModelToRecords({ ...build, activeColorIds: "all" });
    expect(records.build.activeColorIds).toBeUndefined();
    expect(recordsToBuildModel(records).activeColorIds).toBe("all");
  });

  it("write one record per element, and colors only for an element that has some", () => {
    const records = buildModelToRecords(build);
    expect(records.elements.map((record) => record.elementId).sort()).toEqual(["DDO-1", "DDO-2"]);
    expect(records.colors.map((record) => record.elementId)).toEqual(["DDO-2"]);
  });

  it("copy the build's name and element count into the build's record, for a list", () => {
    const { build: buildRecord } = buildModelToRecords(build);
    expect(buildRecord.name).toBe("My build");
    expect(buildRecord.elementCount).toBe(1);
    expect(buildRecord.designId).toBe(build.description.id);
  });

  it("leave out a row with nothing colored", () => {
    const colorsRecord = colorsRecordFor("design", makeField(), colorsFor(makeField(), { 0: [7, 0, 0, 0] }))!;
    expect(Array.from(colorsRecord.runLengths)).toEqual([4]);
    expect(Array.from(colorsRecord.runStarts)).toEqual([0, 2]);
  });

  it("keep no colors record for an element with nothing colored", () => {
    expect(colorsRecordFor("design", makeField(), new Map())).toBeNull();
  });
});

// ── What autosave rewrites ──

describe("planBuildSave", () => {
  const plane = createDDObject("buildPlane", "DDO-1");
  const fieldA = makeField("DDO-2");
  const fieldB = makeField("DDO-3");
  const ddObjects: Record<DDObjectId, DDObject> = { "DDO-1": plane, "DDO-2": fieldA, "DDO-3": fieldB };
  const baseline: SavedBuildBaseline = {
    designId: "design",
    ddObjectById: new Map(Object.entries(ddObjects)),
    colorChangeCountById: new Map([
      ["DDO-1", 0],
      ["DDO-2", 4],
      ["DDO-3", 0],
    ]),
    activeColorIds: [1, 2],
  };
  const countsAsSaved = (id: DDObjectId) => baseline.colorChangeCountById.get(id) ?? 0;
  // The active colors as saved: the same array, so unchanged.
  const savedColors = baseline.activeColorIds;

  it("writes everything for a build not saved before", () => {
    const plan = planBuildSave(null, "design", ddObjects, savedColors, countsAsSaved);
    expect(plan.activeColorIdsChanged).toBe(true);
    expect(plan.changedElementIds.sort()).toEqual(["DDO-1", "DDO-2", "DDO-3"]);
    expect(plan.changedColorsIds.sort()).toEqual(["DDO-1", "DDO-2", "DDO-3"]);
  });

  it("writes everything when a different build has been loaded", () => {
    const plan = planBuildSave(baseline, "another design", ddObjects, savedColors, countsAsSaved);
    expect(plan.changedElementIds).toHaveLength(3);
  });

  it("writes nothing when nothing changed", () => {
    expect(planBuildSave(baseline, "design", ddObjects, savedColors, countsAsSaved)).toEqual({
      activeColorIdsChanged: false,
      changedElementIds: [],
      changedColorsIds: [],
      removedElementIds: [],
    });
  });

  it("counts a change to the active colors as something to save", () => {
    const plan = planBuildSave(baseline, "design", ddObjects, [1, 2, 3], countsAsSaved);
    expect(plan).toEqual({
      activeColorIdsChanged: true,
      changedElementIds: [],
      changedColorsIds: [],
      removedElementIds: [],
    });
  });

  it("rewrites only the colors of an element whose colors changed", () => {
    const plan = planBuildSave(
      baseline,
      "design",
      ddObjects,
      savedColors,
      (id) => countsAsSaved(id) + (id === "DDO-3" ? 1 : 0),
    );
    expect(plan).toEqual({
      activeColorIdsChanged: false,
      changedElementIds: [],
      changedColorsIds: ["DDO-3"],
      removedElementIds: [],
    });
  });

  it("rewrites a changed element along with its colors", () => {
    const moved = { ...fieldA, position: { x: 50, y: 50 } };
    const plan = planBuildSave(baseline, "design", { ...ddObjects, "DDO-2": moved }, savedColors, countsAsSaved);
    expect(plan).toEqual({
      activeColorIdsChanged: false,
      changedElementIds: ["DDO-2"],
      changedColorsIds: ["DDO-2"],
      removedElementIds: [],
    });
  });

  it("writes an added element and deletes a removed one", () => {
    const { "DDO-3": _removed, ...withoutFieldB } = ddObjects;
    const fieldC = makeField("DDO-4");
    const plan = planBuildSave(baseline, "design", { ...withoutFieldB, "DDO-4": fieldC }, savedColors, countsAsSaved);
    expect(plan).toEqual({
      activeColorIdsChanged: false,
      changedElementIds: ["DDO-4"],
      changedColorsIds: ["DDO-4"],
      removedElementIds: ["DDO-3"],
    });
  });
});
