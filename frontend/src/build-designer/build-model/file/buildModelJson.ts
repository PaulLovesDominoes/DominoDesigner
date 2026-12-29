/**
 * The JSON structure a design is saved as — the object `JSON.stringify` turns
 * into a file's text — as specified in notes/Build Model Format.md. This module
 * holds its TypeScript shape, the constants it is written with, and the error
 * every reader of it throws.
 *
 * Deliberately imports nothing but types: element types import BuildFileError
 * (through readPropertyFields.ts) from their own object-model.ts, and a value
 * import here could turn that into a loading-order cycle back through the
 * registry.
 */

import type { DDObjectId } from "../../object-types/base";
import type { DDObject } from "../../object-types/registry";
import type { ReadonlyDominoColorsByCell } from "../../dominoes/colorMemory";
import type { BuildModel } from "../object-model";
import type { ElementOrigin } from "../elementOrigin";

/** The `format` every design file carries, identifying it at a glance (spec §4.1). */
export const BUILD_MODEL_FORMAT = "domino-design";

/**
 * The version of the spec this app writes, "major.minor" (spec §8). A file with
 * a newer version — even a newer minor — is refused rather than read, because
 * the next save would silently drop whatever this app doesn't understand.
 *
 * 0.2 added elements' optional `origin`, so a release that reads only 0.1
 * refuses these files rather than losing their origins. 0.3 added elements'
 * optional `rotation`, for the same reason.
 */
export const SCHEMA_VERSION = "0.3";

/** The program named in `description.software`. */
export const SOFTWARE_NAME = "Domino-Designer";

/**
 * Prefix of every type name built into Domino Designer: `fieldElement` is
 * written `dd:fieldElement`. A different prefix is left for types defined
 * elsewhere later (spec §4.3).
 */
export const BUILT_IN_TYPE_PREFIX = "dd:";

/** One palette entry: what a color number meant when the design was saved (spec §4.5). */
export interface BuildModelJsonPaletteEntry {
  /**
   * The inventory colour's GDCID (domino-inventory/object-model.ts), in its
   * standard form. Always written; optional when read, since a file assembled
   * by hand may not have one, and such a colour is matched by its colour alone.
   */
  gdcid?: string;
  name: string;
  /** Six lowercase hexadecimal digits, with no leading "#". */
  hex: string;
  brand: string;
  material: string;
  finish: string;
  formFactor: string;
}

/** One element's colors, as runs (spec §5.3). */
export interface BuildModelJsonColors {
  dimensions: string[];
  /**
   * Each run is a starting dimensions index written as text ("43:-3"), then the
   * palette numbers of consecutive dominoes along the last dimension: 0 for
   * unassigned, -1 for hidden.
   */
  runs: [string, number[]][];
}

/**
 * One element: the three things every element has, followed by its type's own
 * property fields (`elementStorage` in object-types/base.ts). Its id is its key
 * in `elements`, so it is not repeated inside.
 */
export interface BuildModelJsonElement {
  /** The type name with its prefix, e.g. "dd:fieldElement". */
  type: string;
  typeVersion: string;
  name: string;
  /**
   * Where the element came from, when it was made in another build
   * (build-model/elementOrigin.ts). Common to every type, like `name`.
   */
  origin?: ElementOrigin;
  /**
   * How far the element is turned on the build plane, in degrees clockwise
   * seen from above, about the middle of its footprint. Written only when it
   * isn't 0. Common to every type, like `name`.
   */
  rotation?: number;
  [propertyField: string]: unknown;
}

/**
 * What a file holds (spec §4.1): a whole build, whose root element is its build
 * plane, or a single element exported on its own, which is its root.
 */
export type BuildModelJsonKind = "build" | "element";

export interface BuildModelJson {
  format: typeof BUILD_MODEL_FORMAT;
  schemaVersion: string;
  kind: BuildModelJsonKind;
  description: {
    id: string;
    /**
     * The document's name: a build's name, or the exported element's. The same
     * as the root element's name, which the app keeps it in; copied here so a
     * list of saved designs can show names without reading their elements.
     */
    name: string;
    created: string;
    updated: string;
    software: { name: string; version: string };
    designer: { providedName: string };
  };
  rootElement: DDObjectId;
  elements: Record<DDObjectId, BuildModelJsonElement>;
  colors: Record<DDObjectId, BuildModelJsonColors>;
  /** Keyed by palette number written as text, since JSON keys are always strings. */
  palette: Record<string, BuildModelJsonPaletteEntry>;
}

/**
 * Something wrong with a design's JSON structure. Its message is written for
 * the user, since it is what they will be shown about a file they tried to open.
 */
export class BuildFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BuildFileError";
  }
}

/**
 * A design just read from its JSON structure, before its colors have been
 * matched against the inventory: the colors are still the file's own palette
 * numbers, with the palette saying what each one meant.
 *
 * Its colors are deliberately under a different name than BuildModel's
 * `dominoColors`, so this can't be handed to loadBuildModel by mistake —
 * BuildModel promises its colors are inventory numbers. `toInventoryNumbers`
 * (readBuildModelJson.ts) turns one into a BuildModel. It has no active colors
 * either, since files don't carry them; toInventoryNumbers works them out.
 */
export interface BuildModelInPaletteNumbers extends Omit<BuildModel, "dominoColors" | "activeColorIds"> {
  /** Whether the file held a whole build or a single element. */
  kind: BuildModelJsonKind;
  ddObjects: Record<DDObjectId, DDObject>;
  /** As BuildModel's `dominoColors`, but each color is a palette number (hidden flag included). */
  dominoColorsInPaletteNumbers: Record<DDObjectId, ReadonlyDominoColorsByCell>;
  /** Palette number -> what it meant when the design was saved. */
  palette: ReadonlyMap<number, BuildModelJsonPaletteEntry>;
}

// ── "major.minor" versions ──
//
// Used for both the file's `schemaVersion` and each element's `typeVersion`,
// which follow the same rules (spec §8): a newer version, even only a newer
// minor, is refused; an older minor needs no upgrade, since a minor change only
// adds; an older major has to be upgraded first.

export interface MajorMinorVersion {
  major: number;
  minor: number;
}

/** Reads a "major.minor" version, e.g. "1.0". `where` names it in the error message. */
export function parseMajorMinorVersion(text: unknown, where: string): MajorMinorVersion {
  const match = typeof text === "string" ? /^(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(text) : null;
  if (!match) {
    throw new BuildFileError(`${where} must be a version like "1.0".`);
  }
  return { major: Number(match[1]), minor: Number(match[2]) };
}

/**
 * How a version found in a file stands against the one this app writes:
 * - "newer": refuse it;
 * - "olderMajor": upgrade it first;
 * - "readable": the same major, and not newer, so it can be read as it is.
 */
export function compareMajorMinorVersion(
  found: MajorMinorVersion,
  current: MajorMinorVersion,
): "newer" | "olderMajor" | "readable" {
  if (found.major > current.major) return "newer";
  if (found.major < current.major) return "olderMajor";
  return found.minor > current.minor ? "newer" : "readable";
}
