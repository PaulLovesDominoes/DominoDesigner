/**
 * A build design as an actual file: the JSON structure as text (spec §2), and
 * back.
 *
 * Indented JSON, readable by hand, except that a list holding only numbers —
 * an element's color runs, which are most of a large file — is written in
 * blocks of NUMBERS_PER_LINE rather than one number per line. Not compressed
 * for now.
 */

import { safeFileName } from "../../../utils/download";
import { BuildFileError } from "./buildModelJson";

/** What an exported build design's file name ends with. */
export const BUILD_MODEL_FILE_EXTENSION = ".json";

/** How many numbers go on each line of a list holding only numbers. */
const NUMBERS_PER_LINE = 20;

/** What each level of nesting is indented by. */
const INDENT_STEP = "  ";

/** The JSON structure as a file of JSON text, laid out by formatJsonValue. */
export function encodeBuildModelFile(json: unknown): Blob {
  return new Blob([formatJsonValue(json, "") + "\n"], { type: "application/json" });
}

/**
 * One value as JSON text, laid out as `JSON.stringify(value, null, 2)` would —
 * except for a list holding only numbers, written NUMBERS_PER_LINE to a line.
 * `indent` is the indenting of the line the value starts on; the lines inside
 * it are indented one step further.
 *
 * Handles only what JSON itself holds (objects, lists, strings, numbers,
 * booleans, null), which is all a build model's JSON structure contains. Like
 * JSON.stringify, it leaves out an object member whose value is undefined.
 */
function formatJsonValue(value: unknown, indent: string): string {
  const innerIndent = indent + INDENT_STEP;

  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";

    // A list of numbers: in blocks, NUMBERS_PER_LINE to a line, each line but
    // the last ending in a comma.
    if (value.every((item) => typeof item === "number")) {
      const numberLines: string[] = [];
      for (let lineStart = 0; lineStart < value.length; lineStart += NUMBERS_PER_LINE) {
        const numbersOnLine = value.slice(lineStart, lineStart + NUMBERS_PER_LINE);
        numberLines.push(innerIndent + numbersOnLine.map((item) => JSON.stringify(item)).join(", "));
      }
      return `[\n${numberLines.join(",\n")}\n${indent}]`;
    }

    // Any other list: one item per line.
    const itemLines = value.map((item) => innerIndent + formatJsonValue(item, innerIndent));
    return `[\n${itemLines.join(",\n")}\n${indent}]`;
  }

  if (value !== null && typeof value === "object") {
    // One member per line, skipping any whose value is undefined.
    const memberLines: string[] = [];
    for (const [key, memberValue] of Object.entries(value)) {
      if (memberValue === undefined) continue;
      memberLines.push(`${innerIndent}${JSON.stringify(key)}: ${formatJsonValue(memberValue, innerIndent)}`);
    }
    if (memberLines.length === 0) return "{}";
    return `{\n${memberLines.join(",\n")}\n${indent}}`;
  }

  // A string, number, boolean or null is written exactly as JSON.stringify writes it.
  return JSON.stringify(value);
}

/**
 * The JSON structure from a file's bytes, ready for readBuildModelJson.
 * Anything that isn't JSON text throws a BuildFileError with a message for the
 * user.
 */
export function decodeBuildModelFile(fileContents: ArrayBuffer): unknown {
  let text: string;
  try {
    // `fatal` makes a byte sequence that isn't valid text an error, rather
    // than quietly turning it into replacement characters.
    text = new TextDecoder("utf-8", { fatal: true }).decode(fileContents);
  } catch {
    throw new BuildFileError("This file is not a Domino Designer build design.");
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new BuildFileError("This file is not a Domino Designer build design, or it is damaged.");
  }
}

/** The file name an exported build design is saved under. */
export function buildModelFileName(buildName: string): string {
  return safeFileName(buildName) + BUILD_MODEL_FILE_EXTENSION;
}
