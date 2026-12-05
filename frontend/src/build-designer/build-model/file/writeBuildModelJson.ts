/**
 * Writing a design as its JSON structure (notes/Build Model Format.md). The
 * result is a plain object; turning it into text and compressing it is the
 * file code's job.
 *
 * Works element by element, and through each element's colors run by run, so
 * it could later hand out its text a piece at a time instead — straight into
 * the browser's gzip and on into a file — without changing what it writes.
 */

import { APP_VERSION } from "../../../version";
import type { InventoryEntry } from "../../../domino-inventory/object-model";
import { getDominoColorStorage, getElementStorage } from "../../object-types/registry";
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
  type BuildModelJsonPaletteEntry,
} from "./buildModelJson";
import { hexForJson } from "./readPropertyFields";

/**
 * The whole build as its JSON structure. Its palette numbers are the
 * inventory's own numbers at the moment of writing, and the palette records
 * what each one meant, so the file can be read against a different inventory.
 */
export function writeBuildModelJson(
  buildModel: BuildModel,
  inventoryEntries: readonly InventoryEntry[],
): BuildModelJson {
  const elements: Record<DDObjectId, BuildModelJsonElement> = {};
  for (const [id, ddObject] of Object.entries(buildModel.ddObjects)) {
    const storage = getElementStorage(ddObject.type);
    elements[id] = {
      type: BUILT_IN_TYPE_PREFIX + ddObject.type,
      typeVersion: storage.typeVersion,
      name: ddObject.name,
      ...storage.writePropertyFields(ddObject),
    };
  }

  const inventoryByNumber = new Map(inventoryEntries.map((entry) => [entry.numericId, entry]));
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
    kind: "build",
    description: {
      id: description.id,
      name: description.name,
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
