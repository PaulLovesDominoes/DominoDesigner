/**
 * Writing a design as its JSON structure (notes/Build Model Format.md). The
 * result is a plain object; turning it into text is the file code's job
 * (buildModelFile.ts).
 *
 * Works element by element, and through each element's colors run by run, so
 * it could later hand out its text a piece at a time instead — straight into a
 * file — without changing what it writes.
 */

import { APP_VERSION } from "../../../version";
import type { InventoryEntry } from "../../../domino-inventory/object-model";
import { getDominoColorStorage, getElementStorage, type DDObject } from "../../object-types/registry";
import type { DDObjectId } from "../../object-types/base";
import { isHiddenColorId } from "../../dominoes/object-model";
import type { BuildModel } from "../object-model";
import {
  BUILD_MODEL_FORMAT,
  BUILT_IN_TYPE_PREFIX,
  SCHEMA_VERSION,
  SOFTWARE_NAME,
  type BuildModelJson,
  type BuildModelJsonColors,
  type BuildModelJsonElement,
  type BuildModelJsonKind,
  type BuildModelJsonPaletteEntry,
} from "./buildModelJson";
import { hexForJson } from "./readPropertyFields";

/**
 * A build model as its JSON structure. Its palette numbers are the inventory's
 * own numbers at the moment of writing, and the palette records what each one
 * meant, so the file can be read against a different inventory.
 *
 * `kind` says what the build model is: a whole build, or a single element
 * gathered on its own by buildModelForElement (elementSubtree.ts). Everything
 * else is written the same way for both.
 */
export function writeBuildModelJson(
  buildModel: BuildModel,
  inventoryEntries: readonly InventoryEntry[],
  kind: BuildModelJsonKind,
): BuildModelJson {
  const elements: Record<DDObjectId, BuildModelJsonElement> = {};
  for (const [id, ddObject] of Object.entries(buildModel.ddObjects)) {
    elements[id] = writeElementJson(ddObject);
  }

  const inventoryByNumber = new Map(inventoryEntries.map((entry) => [entry.inventoryNumber, entry]));
  const paletteNumbersUsed = new Set<number>();

  const colors: Record<DDObjectId, BuildModelJsonColors> = {};
  for (const [id, colorByCell] of Object.entries(buildModel.dominoColors)) {
    const ddObject = buildModel.ddObjects[id];
    const colorStorage = ddObject && getDominoColorStorage(ddObject);
    if (!colorStorage) continue;

    const runs: [string, number[]][] = [];
    colorStorage.readColorRuns(colorByCell, (dimensionsIndex, runColors, count) => {
      const paletteNumbers = new Array<number>(count);
      let anyColored = false;
      for (let k = 0; k < count; k++) {
        const colorId = runColors[k];
        let paletteNumber: number;
        if (isHiddenColorId(colorId)) {
          // Hidden is written alone; the color underneath is dropped (spec §5.1).
          paletteNumber = -1;
        } else if (inventoryByNumber.has(colorId)) {
          paletteNumber = colorId;
          paletteNumbersUsed.add(colorId);
        } else {
          // 0 (unassigned), or a color since deleted from the inventory: the app
          // no longer knows what that one was, so it is saved as unassigned.
          paletteNumber = 0;
        }
        paletteNumbers[k] = paletteNumber;
        if (paletteNumber !== 0) anyColored = true;
      }
      // A run of nothing but unassigned is left out: a domino in no run is
      // unassigned anyway (spec §5.3).
      if (anyColored) runs.push([dimensionsIndex.join(":"), paletteNumbers]);
    });

    if (runs.length > 0) {
      colors[id] = { dimensions: [...colorStorage.dimensionNames], runs };
    }
  }

  const palette: Record<string, BuildModelJsonPaletteEntry> = {};
  for (const paletteNumber of [...paletteNumbersUsed].sort((a, b) => a - b)) {
    const entry = inventoryByNumber.get(paletteNumber)!;
    palette[String(paletteNumber)] = {
      gdcid: entry.gdcid,
      name: entry.colorName,
      hex: hexForJson(entry.color),
      brand: entry.brand,
      material: entry.material,
      finish: entry.finish,
      formFactor: entry.formFactor,
    };
  }

  const { description } = buildModel;
  return {
    format: BUILD_MODEL_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    kind,
    description: {
      id: description.id,
      // The app keeps a design's name only on its root element; the file
      // carries a copy here too (see BuildModelJson's description).
      name: buildModel.ddObjects[buildModel.rootId].name,
      created: description.created,
      updated: description.updated,
      software: { name: SOFTWARE_NAME, version: APP_VERSION },
      designer: { providedName: description.designer.providedName },
    },
    rootElement: buildModel.rootId,
    elements,
    colors,
    palette,
  };
}

/**
 * One element as the file writes it (spec §4.3): its type, its type's version,
 * its name, its origin if it has one, its rotation if it is turned, and its
 * type's own property fields. Its
 * id is not inside; it is the element's key. Also how browser storage keeps an
 * element (build-model/storage/), so that a stored element is upgraded by the
 * same `typeVersion` rules as a file.
 */
export function writeElementJson(ddObject: DDObject): BuildModelJsonElement {
  const storage = getElementStorage(ddObject.type);
  return {
    type: BUILT_IN_TYPE_PREFIX + ddObject.type,
    typeVersion: storage.typeVersion,
    name: ddObject.name,
    ...(ddObject.origin ? { origin: { ...ddObject.origin } } : {}),
    ...(ddObject.rotation ? { rotation: ddObject.rotation } : {}),
    ...storage.writePropertyFields(ddObject),
  };
}
