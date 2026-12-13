/**
 * Reading and writing whole builds in browser storage (src/storage/database.ts):
 * what the Home page's list does to a build without opening it. Saving the open
 * build as it changes, one element at a time, is autosave.ts's.
 *
 * Every function here does nothing (or returns nothing) when there is no
 * database — the app then runs without saving.
 */

import { buildKeyRange, getDatabase } from "../../../storage/database";
import { DEFAULT_BUILD_NAME } from "../../object-types/buildPlane/object-model";
import { newDesignId, type BuildModel } from "../object-model";
import { buildModelToRecords, recordsToBuildModel, type BuildRecord } from "./buildRecords";

/**
 * Saves a whole build, replacing anything stored under its id, in one
 * transaction.
 */
export async function saveWholeBuild(buildModel: BuildModel): Promise<void> {
  const database = getDatabase();
  if (!database) return;
  const records = buildModelToRecords(buildModel);
  const designId = records.build.designId;

  const transaction = database.transaction(["builds", "elements", "colors"], "readwrite");
  // Whatever was stored under this id before goes first, so an element no
  // longer in the build leaves no record behind.
  void transaction.objectStore("elements").delete(buildKeyRange(designId));
  void transaction.objectStore("colors").delete(buildKeyRange(designId));
  void transaction.objectStore("builds").put(records.build);
  for (const elementRecord of records.elements) void transaction.objectStore("elements").put(elementRecord);
  for (const colorsRecord of records.colors) void transaction.objectStore("colors").put(colorsRecord);
  // Every request above belongs to the transaction, and `done` settles once
  // they have all been written — or rejects, with nothing written, if any failed.
  await transaction.done;
}

/** A stored build, read back whole; null if there is none under this id. */
export async function loadStoredBuild(designId: string): Promise<BuildModel | null> {
  const database = getDatabase();
  if (!database) return null;

  const transaction = database.transaction(["builds", "elements", "colors"], "readonly");
  const [build, elements, colors] = await Promise.all([
    transaction.objectStore("builds").get(designId),
    transaction.objectStore("elements").getAll(buildKeyRange(designId)),
    transaction.objectStore("colors").getAll(buildKeyRange(designId)),
  ]);
  if (!build) return null;
  return recordsToBuildModel({ build, elements, colors });
}

/** Whether a build is stored under this id. */
export async function storedBuildExists(designId: string): Promise<boolean> {
  const database = getDatabase();
  if (!database) return false;
  return (await database.getKey("builds", designId)) !== undefined;
}

/**
 * The same build under a new id if this one is already stored, so that saving
 * it adds a copy rather than overwriting the stored one — for a file exported
 * from here and imported again.
 */
export async function withUnusedDesignId(buildModel: BuildModel): Promise<BuildModel> {
  if (!(await storedBuildExists(buildModel.description.id))) return buildModel;
  return { ...buildModel, description: { ...buildModel.description, id: newDesignId() } };
}

/** Every stored build's own record, most recently changed first — enough to list them. */
export async function listStoredBuilds(): Promise<BuildRecord[]> {
  const database = getDatabase();
  if (!database) return [];
  const builds = await database.getAll("builds");
  // ISO dates sort as text in date order.
  return builds.sort((first, second) => second.description.updated.localeCompare(first.description.updated));
}

/**
 * Renames a stored build without opening it. The name lives on the root
 * element, so that element's record changes, as does the build record's copy.
 * Surrounding spaces are dropped and an empty name becomes the default, as
 * renaming in the Build Designer does (build-model/appStoreSlice.ts's renameBuild).
 */
export async function renameStoredBuild(designId: string, name: string): Promise<void> {
  const database = getDatabase();
  if (!database) return;
  const newName = name.trim() || DEFAULT_BUILD_NAME;

  const transaction = database.transaction(["builds", "elements"], "readwrite");
  const build = await transaction.objectStore("builds").get(designId);
  const rootElement = build && (await transaction.objectStore("elements").get([designId, build.rootId]));
  if (!build || !rootElement || build.name === newName) return;

  const updated = new Date().toISOString();
  void transaction.objectStore("elements").put({ ...rootElement, element: { ...rootElement.element, name: newName } });
  void transaction.objectStore("builds").put({
    ...build,
    name: newName,
    description: { ...build.description, updated },
  });
  await transaction.done;
}

/**
 * Stores a copy of a build under a new id, named "Copy of …", and resolves to
 * the copy's id (or null if there was nothing under `designId`).
 */
export async function duplicateStoredBuild(designId: string): Promise<string | null> {
  const original = await loadStoredBuild(designId);
  if (!original) return null;

  const now = new Date().toISOString();
  const root = original.ddObjects[original.rootId];
  const copy: BuildModel = {
    ...original,
    description: { ...original.description, id: newDesignId(), created: now, updated: now },
    ddObjects: { ...original.ddObjects, [original.rootId]: { ...root, name: `Copy of ${root.name}` } },
  };
  await saveWholeBuild(copy);
  return copy.description.id;
}

/** Deletes a stored build and every record belonging to it, in one transaction. */
export async function deleteStoredBuild(designId: string): Promise<void> {
  const database = getDatabase();
  if (!database) return;
  const transaction = database.transaction(["builds", "elements", "colors"], "readwrite");
  void transaction.objectStore("builds").delete(designId);
  void transaction.objectStore("elements").delete(buildKeyRange(designId));
  void transaction.objectStore("colors").delete(buildKeyRange(designId));
  await transaction.done;
}
