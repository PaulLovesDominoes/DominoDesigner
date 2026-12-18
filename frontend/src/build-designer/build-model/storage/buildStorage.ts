/**
 * Reading and writing whole builds in browser storage (src/storage/database.ts):
 * what the Home page's list does to a build without opening it. Saving the open
 * build as it changes, one element at a time, is autosave.ts's.
 *
 * Every function here does nothing (or returns nothing) when there is no
 * database — the app then runs without saving.
 */

import { useStore } from "../../../store";
import { buildKeyRange, getDatabase } from "../../../storage/database";
import { DEFAULT_BUILD_NAME } from "../../object-types/buildPlane/object-model";
import { isHiddenColorId, withHiddenColorId, withoutHiddenColorId } from "../../dominoes/object-model";
import { colorIdsOnCurrentDominoes, newDesignId, type BuildModel } from "../object-model";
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

/** A build, as named in the Inventory screen's "Used in" lists. */
export interface BuildUsingColor {
  designId: string;
  name: string;
}

/**
 * Every inventory number painted on a build's dominoes, with the builds using
 * each — what the Inventory screen needs to know before it lets a colour be
 * deleted for good from Other Dominoes: one still in use must stay.
 *
 * Reads every stored build's colors, which are only ever its current dominoes,
 * a hidden domino counting for the colour under it. In a browser that can't
 * store builds, the build in memory is read instead, being the only one there
 * is. With storage, the copy in memory is left alone: the stored copy was saved
 * on leaving the Build Designer, and is the one Replace in Builds rewrites, so
 * the copy in memory may be out of date (opening the build reads it afresh).
 */
export async function inventoryNumbersInUse(): Promise<Map<number, BuildUsingColor[]>> {
  // Inventory number -> design id -> the build, so a build is listed once per colour.
  const buildsByInventoryNumber = new Map<number, Map<string, BuildUsingColor>>();
  const addUse = (inventoryNumber: number, build: BuildUsingColor) => {
    let builds = buildsByInventoryNumber.get(inventoryNumber);
    if (!builds) buildsByInventoryNumber.set(inventoryNumber, (builds = new Map()));
    builds.set(build.designId, build);
  };

  // The stored builds: each colors record, then each domino's colour in it.
  const database = getDatabase();
  if (database) {
    const transaction = database.transaction(["builds", "colors"], "readonly");
    const [buildRecords, colorsRecords] = await Promise.all([
      transaction.objectStore("builds").getAll(),
      transaction.objectStore("colors").getAll(),
    ]);
    const buildByDesignId = new Map(
      buildRecords.map((buildRecord) => [buildRecord.designId, { designId: buildRecord.designId, name: buildRecord.name }]),
    );
    for (const colorsRecord of colorsRecords) {
      const build = buildByDesignId.get(colorsRecord.designId);
      if (!build) continue;
      // Colours already seen in this record, so the inner work runs once per
      // colour rather than once per domino.
      const seenInRecord = new Set<number>();
      for (const colorId of colorsRecord.colors) {
        if (seenInRecord.has(colorId)) continue;
        seenInRecord.add(colorId);
        const inventoryNumber = withoutHiddenColorId(colorId);
        if (inventoryNumber !== 0) addUse(inventoryNumber, build);
      }
    }
  } else {
    // No storage: the build in memory.
    const buildInMemory = useStore.getState().readBuildModel();
    const build = {
      designId: buildInMemory.description.id,
      name: buildInMemory.ddObjects[buildInMemory.rootId]?.name ?? "",
    };
    for (const inventoryNumber of colorIdsOnCurrentDominoes(buildInMemory.ddObjects, buildInMemory.dominoColors)) {
      addUse(inventoryNumber, build);
    }
  }

  // Each colour's builds as a list, by name.
  const buildsUsingEachColor = new Map<number, BuildUsingColor[]>();
  for (const [inventoryNumber, builds] of buildsByInventoryNumber) {
    buildsUsingEachColor.set(
      inventoryNumber,
      [...builds.values()].sort((first, second) => first.name.localeCompare(second.name)),
    );
  }
  return buildsUsingEachColor;
}

/**
 * Repaints a stored build's dominoes of one colour with another, in one
 * transaction: every domino holding `oldInventoryNumber` gets
 * `newInventoryNumber`, a hidden one staying hidden over its new colour. The new
 * colour is made active in the build, since its dominoes now use it. The
 * build's `updated` is left alone: this is housekeeping on the inventory's
 * behalf, not an edit to the build, so it doesn't move the build up Home's
 * list. For the Inventory screen's Replace in Builds, which runs it once per
 * build so that it can show its progress.
 *
 * Changes nothing in the build on screen: the Inventory screen is reached only
 * from Home, and opening a build reads it afresh from storage.
 */
export async function replaceColorInStoredBuild(
  designId: string,
  oldInventoryNumber: number,
  newInventoryNumber: number,
): Promise<void> {
  const database = getDatabase();
  if (!database) return;

  const transaction = database.transaction(["builds", "colors"], "readwrite");
  const buildStore = transaction.objectStore("builds");
  const colorsStore = transaction.objectStore("colors");
  const [buildRecord, colorsRecords] = await Promise.all([
    buildStore.get(designId),
    colorsStore.getAll(buildKeyRange(designId)),
  ]);
  if (!buildRecord) return;

  // Each element's colors: every domino of the old colour gets the new one,
  // and the record is written back only if something changed.
  let anyReplaced = false;
  for (const colorsRecord of colorsRecords) {
    const colors = Uint32Array.from(colorsRecord.colors);
    let replacedInRecord = false;
    for (let k = 0; k < colors.length; k++) {
      if (withoutHiddenColorId(colors[k]) !== oldInventoryNumber) continue;
      colors[k] = isHiddenColorId(colors[k]) ? withHiddenColorId(newInventoryNumber) : newInventoryNumber;
      replacedInRecord = true;
    }
    if (!replacedInRecord) continue;
    anyReplaced = true;
    void colorsStore.put({ ...colorsRecord, colors });
  }

  // The new colour made active, if the build has a list without it. A build
  // stored with no list has every colour active already.
  const activeColorIds = buildRecord.activeColorIds;
  if (anyReplaced && activeColorIds && !activeColorIds.includes(newInventoryNumber)) {
    void buildStore.put({
      ...buildRecord,
      activeColorIds: [...activeColorIds, newInventoryNumber].sort((first, second) => first - second),
    });
  }
  await transaction.done;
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
