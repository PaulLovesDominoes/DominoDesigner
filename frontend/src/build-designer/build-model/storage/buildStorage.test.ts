// A stand-in for the browser's IndexedDB, kept in memory, so the storage code
// can run in Node. Importing it puts `indexedDB` and `IDBKeyRange` where the
// browser would.
import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it } from "vitest";

import { getDatabase, openDatabase } from "../../../storage/database";
import { createDDObject, getDominoColorStorage } from "../../object-types/registry";
import type { DominoColorsByCell } from "../../dominoes/colorMemory";
import type { BuildPlaneDDObject } from "../../object-types/buildPlane/object-model";
import type { FieldElementDDObject } from "../../object-types/fieldElement/object-model";
import { createEmptyBuildModel, type BuildModel } from "../object-model";
import {
  deleteStoredBuild,
  listStoredBuilds,
  loadStoredBuild,
  saveWholeBuild,
  storedBuildExists,
} from "./buildStorage";

/** A build plane holding one field, whose first two dominoes are colored. */
function makeBuild(name: string): BuildModel {
  const empty = createEmptyBuildModel();
  const plane = empty.ddObjects[empty.rootId] as BuildPlaneDDObject;
  const field = createDDObject("fieldElement", "DDO-2") as FieldElementDDObject;
  const fieldColors: DominoColorsByCell = new Map();
  getDominoColorStorage(field)!.writeColorRun(fieldColors, [0, 0], [3, 4], 2);
  return {
    ...empty,
    ddObjects: { [plane.id]: { ...plane, name, children: [field.id] }, [field.id]: field },
    dominoColors: { [field.id]: fieldColors },
  };
}

beforeAll(async () => {
  await openDatabase();
});

describe("build storage", () => {
  it("opens the database", () => {
    expect(getDatabase()).not.toBeNull();
  });

  it("saves a build and reads it back", async () => {
    const build = makeBuild("Saved build");
    await saveWholeBuild(build);
    expect(await storedBuildExists(build.description.id)).toBe(true);
    const readBack = await loadStoredBuild(build.description.id);
    expect(readBack?.ddObjects).toEqual(build.ddObjects);
    expect(readBack?.dominoColors).toEqual(build.dominoColors);
  });

  it("keeps two builds apart, and deletes one with all its records", async () => {
    const first = makeBuild("First");
    const second = makeBuild("Second");
    await saveWholeBuild(first);
    await saveWholeBuild(second);

    await deleteStoredBuild(first.description.id);
    expect(await loadStoredBuild(first.description.id)).toBeNull();
    expect(await getDatabase()!.getAll("elements", IDBKeyRange.bound([first.description.id], [first.description.id, []]))).toEqual([]);
    // The other build is untouched.
    expect((await loadStoredBuild(second.description.id))?.ddObjects).toEqual(second.ddObjects);
  });

  it("lists builds by their own records", async () => {
    const build = makeBuild("Listed build");
    await saveWholeBuild(build);
    const listed = await listStoredBuilds();
    expect(listed.find((record) => record.designId === build.description.id)?.name).toBe("Listed build");
  });

  it("finds nothing under an id never saved", async () => {
    expect(await loadStoredBuild("nosuchbuild")).toBeNull();
    expect(await storedBuildExists("nosuchbuild")).toBe(false);
  });
});
