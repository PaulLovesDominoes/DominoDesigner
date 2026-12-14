/**
 * A build model as the records browser storage keeps (src/storage/database.ts),
 * and back. Pure: nothing here touches the database or the store.
 *
 * A build is split into one record for the build itself, one per element and
 * one per element's colors, so a change to one element rewrites only that
 * element's records (autosave.ts).
 *
 * This copy is read back only by this app, which shapes it in two ways that
 * differ from a file (notes/Build Model Format.md, §10):
 * - **Colors are inventory numbers**, with no palette. The inventory is kept in
 *   the same database and never reuses a number, so a stored number always
 *   means the color it meant when saved.
 * - **A hidden domino keeps the color underneath it**, in the app's own form
 *   (the hidden flag on top of the inventory number), as it does on screen.
 *
 * Elements are kept in the file's element form rather than as the app's own
 * objects: a type's in-memory shape may change from one release to the next,
 * and the file form carries a `typeVersion` that the type knows how to upgrade.
 */

import { getDominoColorStorage, type DDObject } from "../../object-types/registry";
import type { DDObjectId } from "../../object-types/base";
import type { DominoColorsByCell, ReadonlyDominoColorsByCell } from "../../dominoes/colorMemory";
import type { ActiveColorIds, BuildModel, DesignDescription } from "../object-model";
import type { BuildModelJsonElement } from "../file/buildModelJson";
import { writeElementJson } from "../file/writeBuildModelJson";
import { readElementJson } from "../file/readBuildModelJson";

/** The record for a build as a whole: small, and all a list of builds needs to read. */
export interface BuildRecord {
  /** The key: the build's global id, the same as `description.id`. */
  designId: string;
  description: DesignDescription;
  /** A copy of the root element's name, where the app keeps it, so a list can show it. */
  name: string;
  rootId: DDObjectId;
  /** How many elements the build holds, not counting the build plane. */
  elementCount: number;
  /**
   * The build's active colors, as inventory numbers (BuildModel.activeColorIds).
   * Absent means every inventory color: a record saved before builds had their
   * own active colors has none, and is read as "all".
   */
  activeColorIds?: number[];
}

/** One element, in the file's element form (spec §4.3). */
export interface ElementRecord {
  designId: string;
  elementId: DDObjectId;
  element: BuildModelJsonElement;
}

/**
 * One element's colors, as its color runs (spec §5.3) laid end to end in three
 * typed arrays — arrays of plain numbers of one fixed size, which IndexedDB
 * stores as they are, with nothing converted to text.
 */
export interface ColorsRecord {
  designId: string;
  elementId: DDObjectId;
  /** The element type's dimension names when saved, e.g. ["row", "domino"]. */
  dimensionNames: string[];
  /** Each run's starting dimensions index, one value per dimension, run after run. */
  runStarts: Int32Array;
  /** How many dominoes each run holds. */
  runLengths: Uint32Array;
  /** Every run's colors one after another: inventory numbers, hidden flag included, 0 for unassigned. */
  colors: Uint32Array;
}

/** Every record of one build. */
export interface BuildRecords {
  build: BuildRecord;
  elements: ElementRecord[];
  colors: ColorsRecord[];
}

/** The record for the build as a whole. */
export function buildRecordFor(
  description: DesignDescription,
  ddObjects: Record<DDObjectId, DDObject>,
  rootId: DDObjectId,
  activeColorIds: ActiveColorIds,
): BuildRecord {
  return {
    designId: description.id,
    description,
    name: ddObjects[rootId]?.name ?? "",
    rootId,
    elementCount: Object.keys(ddObjects).length - 1,
    // "all" is stored as no list, which reads back as "all".
    ...(activeColorIds === "all" ? {} : { activeColorIds: [...activeColorIds] }),
  };
}

/** The record for one element. */
export function elementRecordFor(designId: string, ddObject: DDObject): ElementRecord {
  return { designId, elementId: ddObject.id, element: writeElementJson(ddObject) };
}

/**
 * The record for one element's colors, read from `colorByCell` through the
 * element type's own color runs. Null when there is nothing to keep: the type
 * has no dominoes, or none of its current dominoes is colored or hidden.
 *
 * Like a file, only the element's current dominoes are kept; colors color
 * memory remembers for dominoes cut off by a shrink are not.
 */
export function colorsRecordFor(
  designId: string,
  ddObject: DDObject,
  colorByCell: ReadonlyDominoColorsByCell,
): ColorsRecord | null {
  const colorStorage = getDominoColorStorage(ddObject);
  if (!colorStorage) return null;

  const runStarts: number[] = [];
  const runLengths: number[] = [];
  const colors: number[] = [];
  colorStorage.readColorRuns(colorByCell, (dimensionsIndex, runColors, count) => {
    // A run with nothing colored or hidden in it is left out: a domino in no
    // run is unassigned anyway.
    let anyColored = false;
    for (let k = 0; k < count; k++) {
      if (runColors[k] !== 0) {
        anyColored = true;
        break;
      }
    }
    if (!anyColored) return;

    // Copied, since the arrays readColorRuns hands over are reused for the next run.
    for (const value of dimensionsIndex) runStarts.push(value);
    runLengths.push(count);
    for (let k = 0; k < count; k++) colors.push(runColors[k]);
  });

  if (runLengths.length === 0) return null;
  return {
    designId,
    elementId: ddObject.id,
    dimensionNames: [...colorStorage.dimensionNames],
    runStarts: Int32Array.from(runStarts),
    runLengths: Uint32Array.from(runLengths),
    colors: Uint32Array.from(colors),
  };
}

/** Every record of a build model, for saving it whole. */
export function buildModelToRecords(buildModel: BuildModel): BuildRecords {
  const designId = buildModel.description.id;
  const elements: ElementRecord[] = [];
  const colors: ColorsRecord[] = [];

  // One element record per element, and a colors record for each one colored.
  for (const ddObject of Object.values(buildModel.ddObjects)) {
    elements.push(elementRecordFor(designId, ddObject));
    const colorByCell = buildModel.dominoColors[ddObject.id];
    const colorsRecord = colorByCell && colorsRecordFor(designId, ddObject, colorByCell);
    if (colorsRecord) colors.push(colorsRecord);
  }

  return {
    build: buildRecordFor(
      buildModel.description,
      buildModel.ddObjects,
      buildModel.rootId,
      buildModel.activeColorIds,
    ),
    elements,
    colors,
  };
}

/**
 * A build model from its records. Each element is read as a file's would be,
 * so one saved by an older release is upgraded through its type. Throws if a
 * record can't be read — a stored build is written only by this app, so that
 * means a bug or a damaged database.
 */
export function recordsToBuildModel(records: BuildRecords): BuildModel {
  // The elements, each read back from its file form.
  const ddObjects: Record<DDObjectId, DDObject> = {};
  for (const elementRecord of records.elements) {
    ddObjects[elementRecord.elementId] = readElementJson(elementRecord.elementId, elementRecord.element);
  }
  if (!ddObjects[records.build.rootId]) {
    throw new Error(`The stored build ${records.build.designId} has no root element.`);
  }

  // Each element's colors, written run by run through its type.
  const dominoColors: Record<DDObjectId, ReadonlyDominoColorsByCell> = {};
  for (const colorsRecord of records.colors) {
    const ddObject = ddObjects[colorsRecord.elementId];
    const colorStorage = ddObject && getDominoColorStorage(ddObject);
    if (!colorStorage) continue;
    const dimensionCount = colorStorage.dimensionNames.length;
    if (colorsRecord.dimensionNames.join(":") !== colorStorage.dimensionNames.join(":")) {
      throw new Error(`The stored colors of ${colorsRecord.elementId} have the wrong dimensions.`);
    }

    const colorByCell: DominoColorsByCell = new Map();
    let colorOffset = 0;
    for (let runIndex = 0; runIndex < colorsRecord.runLengths.length; runIndex++) {
      const runLength = colorsRecord.runLengths[runIndex];
      colorStorage.writeColorRun(
        colorByCell,
        colorsRecord.runStarts.subarray(runIndex * dimensionCount, (runIndex + 1) * dimensionCount),
        colorsRecord.colors.subarray(colorOffset, colorOffset + runLength),
        runLength,
      );
      colorOffset += runLength;
    }
    if (colorByCell.size > 0) dominoColors[colorsRecord.elementId] = colorByCell;
  }

  return {
    description: records.build.description,
    ddObjects,
    rootId: records.build.rootId,
    dominoColors,
    activeColorIds: records.build.activeColorIds ?? "all",
  };
}
