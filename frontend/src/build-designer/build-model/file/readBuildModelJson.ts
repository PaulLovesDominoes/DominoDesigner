/**
 * Reading a design from its JSON structure (notes/Build Model Format.md), and
 * turning the result's palette numbers into inventory numbers.
 *
 * A file may come from anyone, so everything is checked before any of it
 * reaches the app, and anything wrong throws a BuildFileError whose message is
 * written for the user. Nothing here touches the store: a file that fails
 * leaves the design on screen exactly as it was.
 */

import {
  getDominoColorStorage,
  getElementStorage,
  isDDObjectType,
  type DDObject,
} from "../../object-types/registry";
import type { DDObjectId } from "../../object-types/base";
import { storedRotation } from "../../object-types/turnOnPlane";
import type {
  DominoColorsByCell,
  ReadonlyDominoColorsByCell,
} from "../../dominoes/colorMemory";
import {
  HIDDEN_COLOR_FLAG,
  isHiddenColorId,
  withHiddenColorId,
  withoutHiddenColorId,
} from "../../dominoes/object-model";
import {
  activeColorIdsForImport,
  withDesignIdPrefix,
  type BuildModel,
  type DesignDescription,
} from "../object-model";
import {
  BUILD_MODEL_FORMAT,
  BUILT_IN_TYPE_PREFIX,
  BuildFileError,
  compareMajorMinorVersion,
  parseMajorMinorVersion,
  SCHEMA_VERSION,
  type BuildModelInPaletteNumbers,
  type BuildModelJsonPaletteEntry,
} from "./buildModelJson";
import { isJsonObject, readHexColor, readString } from "./readPropertyFields";
import type { ElementOrigin } from "../elementOrigin";
import { normalizeGdcid } from "../../../domino-inventory/object-model";

/** The `DDO-<n>` form every element id has (spec §6). */
const ELEMENT_ID_PATTERN = /^DDO-\d+$/;

/** A palette key: a whole number from 1 up, written without leading zeros. */
const PALETTE_KEY_PATTERN = /^[1-9]\d*$/;

/** One value of a written dimensions index ("43:-3"): a whole number. */
const INDEX_VALUE_PATTERN = /^-?\d+$/;

/**
 * Reads a design from its JSON structure — what `JSON.parse` returns for the
 * file's text — whether it holds a whole build or a single element. Throws
 * BuildFileError on anything malformed.
 *
 * The colors come back as the file's own palette numbers, with its palette;
 * `toInventoryNumbers` below turns them into the inventory's numbers once it
 * has been decided which inventory color each palette entry is.
 */
export function readBuildModelJson(json: unknown): BuildModelInPaletteNumbers {
  if (!isJsonObject(json) || json.format !== BUILD_MODEL_FORMAT) {
    throw new BuildFileError("This file is not a Domino Designer design.");
  }

  checkSchemaVersion(json.schemaVersion);

  const kind = json.kind;
  if (kind !== "build" && kind !== "element") {
    throw new BuildFileError('This design\'s "kind" must be "build" or "element".');
  }

  const { description, name } = readDescription(json.description);
  const ddObjects = readElements(json.elements);

  const rootId = readString(json, "rootElement", "This design");
  if (!ddObjects[rootId]) {
    throw new BuildFileError(`This design's root element, ${rootId}, isn't in the file.`);
  }
  checkTree(ddObjects, rootId);

  // The app keeps a design's name on its root element only, so the
  // description's copy is given to it. The description's is the one used:
  // files written before the name moved onto the root carry the build's name
  // there and a placeholder on the build plane. Files written since have the
  // two the same.
  ddObjects[rootId] = { ...ddObjects[rootId], name };

  const palette = readPalette(json.palette);
  const dominoColorsInPaletteNumbers = readColors(json.colors, ddObjects, palette);

  return { kind, description, ddObjects, rootId, dominoColorsInPaletteNumbers, palette };
}

/**
 * The same design with every color turned from a palette number into an
 * inventory number, ready for loadBuildModel. `paletteToInventory` says which
 * inventory number each palette number becomes; a palette number it doesn't
 * list becomes unassigned. A hidden domino stays hidden.
 */
export function toInventoryNumbers(
  buildModel: BuildModelInPaletteNumbers,
  paletteToInventory: ReadonlyMap<number, number>,
): BuildModel {
  const dominoColors: Record<DDObjectId, ReadonlyDominoColorsByCell> = {};
  for (const [id, colorsInPaletteNumbers] of Object.entries(
    buildModel.dominoColorsInPaletteNumbers,
  )) {
    const colorByCell: DominoColorsByCell = new Map();
    for (const [cellId, paletteColor] of colorsInPaletteNumbers) {
      const paletteNumber = withoutHiddenColorId(paletteColor);
      const inventoryNumber =
        paletteNumber === 0 ? 0 : (paletteToInventory.get(paletteNumber) ?? 0);
      const colorId = isHiddenColorId(paletteColor)
        ? withHiddenColorId(inventoryNumber)
        : inventoryNumber;
      if (colorId !== 0) colorByCell.set(cellId, colorId);
    }
    if (colorByCell.size > 0) dominoColors[id] = colorByCell;
  }

  return {
    description: buildModel.description,
    ddObjects: buildModel.ddObjects,
    rootId: buildModel.rootId,
    dominoColors,
    // A file carries no active colors: the colors it uses become the active ones.
    activeColorIds: activeColorIdsForImport(dominoColors),
  };
}

// ── The parts of a file ──

function checkSchemaVersion(schemaVersion: unknown) {
  const found = parseMajorMinorVersion(schemaVersion, 'This design\'s "schemaVersion"');
  const current = parseMajorMinorVersion(SCHEMA_VERSION, "SCHEMA_VERSION");
  switch (compareMajorMinorVersion(found, current)) {
    case "newer":
      throw new BuildFileError(
        `This design was saved by a newer version of Domino Designer (format ${String(schemaVersion)}). ` +
          "Reload the page to get the latest version, then open it again.",
      );
    case "olderMajor":
      // No older major version exists yet. When one does, its upgrade steps run
      // here, in order, before anything else reads the file (spec §8).
      throw new BuildFileError(
        `This design uses an older format (${String(schemaVersion)}) that this version of Domino Designer can't read.`,
      );
    case "readable":
      return;
  }
}

/**
 * The description, and apart from it the design's name, which the app keeps
 * on the root element rather than in its DesignDescription.
 */
function readDescription(value: unknown): { description: DesignDescription; name: string } {
  const where = "This design's description";
  if (!isJsonObject(value)) throw new BuildFileError(`${where} is missing.`);
  const designer = value.designer;
  if (!isJsonObject(designer)) {
    throw new BuildFileError(`${where}: "designer" is missing.`);
  }
  // `software` is not read: it records what wrote the file, for finding files
  // written by a release with a known bug, and is never used to read one (§8).
  return {
    description: {
      id: withDesignIdPrefix(readString(value, "id", where)),
      created: readString(value, "created", where),
      updated: readString(value, "updated", where),
      designer: { providedName: readString(designer, "providedName", `${where} "designer"`) },
    },
    name: readString(value, "name", where),
  };
}

function readElements(value: unknown): Record<DDObjectId, DDObject> {
  if (!isJsonObject(value)) {
    throw new BuildFileError("This design's elements are missing.");
  }

  const ddObjects: Record<DDObjectId, DDObject> = {};
  for (const [id, element] of Object.entries(value)) {
    if (!ELEMENT_ID_PATTERN.test(id)) {
      throw new BuildFileError(`"${id}" is not an element id, which look like "DDO-3".`);
    }
    ddObjects[id] = readElementJson(id, element);
  }
  return ddObjects;
}

/**
 * One element from its JSON form (spec §4.3), upgrading an older `typeVersion`
 * through its type. Throws BuildFileError on anything malformed. Also how
 * browser storage reads an element back (build-model/storage/), so a stored
 * element is upgraded exactly as a file's is.
 */
export function readElementJson(id: DDObjectId, element: unknown): DDObject {
  if (!isJsonObject(element)) {
    throw new BuildFileError(`${id} is not an element.`);
  }

  const typeName = readString(element, "type", id);
  const type = typeName.startsWith(BUILT_IN_TYPE_PREFIX)
    ? typeName.slice(BUILT_IN_TYPE_PREFIX.length)
    : undefined;
  if (type === undefined || !isDDObjectType(type)) {
    throw new BuildFileError(
      `${id} is a kind of element ("${typeName}") that this version of Domino Designer doesn't know.`,
    );
  }

  const storage = getElementStorage(type);
  // The fields every element has are taken out here; the rest are the type's own.
  const { type: _type, typeVersion, name, origin: originJson, rotation: rotationJson, ...rest } = element;
  let propertyFields: Record<string, unknown> = rest;
  const origin = originJson === undefined ? undefined : readOrigin(originJson, id);
  const rotation = rotationJson === undefined ? undefined : readRotation(rotationJson, id);

  const found = parseMajorMinorVersion(typeVersion, `${id}: "typeVersion"`);
  const current = parseMajorMinorVersion(storage.typeVersion, `${type}'s typeVersion`);
  switch (compareMajorMinorVersion(found, current)) {
    case "newer":
      throw new BuildFileError(
        `${id} was saved by a newer version of Domino Designer (${typeName} ${String(typeVersion)}). ` +
          "Reload the page to get the latest version, then open it again.",
      );
    case "olderMajor":
      // One major version at a time, so a type only ever has to describe the
      // step from each major to the next.
      for (let major = found.major; major < current.major; major++) {
        if (!storage.upgradePropertyFields) {
          throw new BuildFileError(
            `${id} uses an older version of ${typeName} (${String(typeVersion)}) that this version of Domino Designer can't read.`,
          );
        }
        propertyFields = storage.upgradePropertyFields(propertyFields, major);
      }
      break;
    case "readable":
      break;
  }

  const ddObject = storage.readPropertyFields(propertyFields, {
    id,
    name: readString({ name }, "name", id),
  });
  return {
    ...ddObject,
    ...(origin ? { origin } : {}),
    ...(rotation !== undefined ? { rotation } : {}),
  };
}

/**
 * An element's rotation (spec §4.3): a number of degrees, kept as this app
 * keeps it, less any whole turns, and left out for none.
 */
function readRotation(value: unknown, id: DDObjectId): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new BuildFileError(`${id}'s rotation is not a number.`);
  }
  return storedRotation(value);
}

/** An element's origin (spec §4.3): six pieces of text, every one required. */
function readOrigin(value: unknown, id: DDObjectId): ElementOrigin {
  const where = `${id}'s origin`;
  if (!isJsonObject(value)) throw new BuildFileError(`${where} is not in the expected form.`);
  return {
    designId: readString(value, "designId", where),
    elementId: readString(value, "elementId", where),
    elementName: readString(value, "elementName", where),
    buildName: readString(value, "buildName", where),
    designer: readString(value, "designer", where),
    date: readString(value, "date", where),
  };
}

/**
 * Every element must be reached from the root exactly once: no child id that
 * isn't in the file, no element listed twice (which also catches a loop, since
 * a loop reaches some element a second time), and no element left outside the
 * tree.
 */
function checkTree(ddObjects: Record<DDObjectId, DDObject>, rootId: DDObjectId) {
  const reached = new Set<DDObjectId>();
  const visit = (id: DDObjectId) => {
    if (reached.has(id)) {
      throw new BuildFileError(`${id} appears more than once in the design's tree of elements.`);
    }
    reached.add(id);
    const ddObject = ddObjects[id];
    if ("children" in ddObject) {
      for (const childId of ddObject.children) {
        if (!ddObjects[childId]) {
          throw new BuildFileError(`${id} lists ${childId} among its children, but it isn't in the file.`);
        }
        visit(childId);
      }
    }
  };
  visit(rootId);

  for (const id of Object.keys(ddObjects)) {
    if (!reached.has(id)) {
      throw new BuildFileError(`${id} isn't part of the design's tree of elements.`);
    }
  }
}

function readPalette(value: unknown): Map<number, BuildModelJsonPaletteEntry> {
  if (!isJsonObject(value)) {
    throw new BuildFileError("This design's palette is missing.");
  }

  const palette = new Map<number, BuildModelJsonPaletteEntry>();
  for (const [key, entry] of Object.entries(value)) {
    // JSON keys are always text, so the number is read out of the key. It must
    // stay below the hidden flag, which is added on top of a color number.
    const paletteNumber = Number(key);
    if (!PALETTE_KEY_PATTERN.test(key) || paletteNumber >= HIDDEN_COLOR_FLAG) {
      throw new BuildFileError(`"${key}" is not a palette number, which are whole numbers from 1 up.`);
    }
    const where = `Palette color ${key}`;
    if (!isJsonObject(entry)) throw new BuildFileError(`${where} is not a color.`);
    palette.set(paletteNumber, {
      ...readGdcid(entry, where),
      name: readString(entry, "name", where),
      // Kept in the file's form, without "#", for whatever matches the palette
      // against the inventory.
      hex: readHexColor(entry, "hex", where).slice(1),
      brand: readString(entry, "brand", where),
      material: readString(entry, "material", where),
      finish: readString(entry, "finish", where),
      formFactor: readString(entry, "formFactor", where),
    });
  }
  return palette;
}

/**
 * A palette entry's GDCID in its standard form, as a field to spread into the
 * entry — or no field at all when the file gives none, which is allowed.
 */
function readGdcid(entry: Record<string, unknown>, where: string): { gdcid?: string } {
  if (entry.gdcid === undefined) return {};
  const gdcid = typeof entry.gdcid === "string" ? normalizeGdcid(entry.gdcid) : null;
  if (gdcid === null) {
    throw new BuildFileError(
      `${where}: "gdcid" must be a Global Domino Color ID, which starts with "GDC".`,
    );
  }
  return { gdcid };
}

function readColors(
  value: unknown,
  ddObjects: Record<DDObjectId, DDObject>,
  palette: ReadonlyMap<number, BuildModelJsonPaletteEntry>,
): Record<DDObjectId, ReadonlyDominoColorsByCell> {
  if (!isJsonObject(value)) {
    throw new BuildFileError("This design's colors are missing.");
  }

  const dominoColors: Record<DDObjectId, ReadonlyDominoColorsByCell> = {};
  for (const [id, elementColors] of Object.entries(value)) {
    const ddObject = ddObjects[id];
    if (!ddObject) {
      throw new BuildFileError(`The design has colors for ${id}, which isn't in the file.`);
    }
    const colorStorage = getDominoColorStorage(ddObject);
    if (!colorStorage) {
      throw new BuildFileError(`The design has colors for ${id}, which has no dominoes.`);
    }
    if (!isJsonObject(elementColors)) {
      throw new BuildFileError(`${id}'s colors are not in the expected form.`);
    }

    const { dimensionNames } = colorStorage;
    const dimensions = elementColors.dimensions;
    if (
      !Array.isArray(dimensions) ||
      dimensions.length !== dimensionNames.length ||
      dimensions.some((name, i) => name !== dimensionNames[i])
    ) {
      throw new BuildFileError(
        `${id}'s colors must have the dimensions ${JSON.stringify(dimensionNames)}.`,
      );
    }

    const runs = elementColors.runs;
    if (!Array.isArray(runs)) {
      throw new BuildFileError(`${id}'s colors have no list of runs.`);
    }

    const colorByCell: DominoColorsByCell = new Map();
    for (const run of runs) {
      if (!Array.isArray(run) || run.length !== 2 || typeof run[0] !== "string" || !Array.isArray(run[1])) {
        throw new BuildFileError(`${id} has a color run that is not in the expected form.`);
      }
      const [startText, runColors] = run as [string, unknown[]];

      const startValues = startText.split(":");
      if (
        startValues.length !== dimensionNames.length ||
        !startValues.every((part) => INDEX_VALUE_PATTERN.test(part) && Number.isSafeInteger(Number(part)))
      ) {
        throw new BuildFileError(
          `${id} has a color run starting at "${startText}", which is not a domino's position.`,
        );
      }

      const colors = runColors.map((color) => {
        if (color === -1) return HIDDEN_COLOR_FLAG; // hidden, with nothing underneath
        if (color === 0) return 0;
        if (typeof color === "number" && palette.has(color)) return color;
        throw new BuildFileError(`${id} uses color ${JSON.stringify(color)}, which isn't in the palette.`);
      });
      colorStorage.writeColorRun(colorByCell, startValues.map(Number), colors, colors.length);
    }

    if (colorByCell.size > 0) dominoColors[id] = colorByCell;
  }
  return dominoColors;
}
