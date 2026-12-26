/**
 * Small helpers for reading an element's property fields out of a design's
 * JSON structure, used by each element type's `elementStorage.readPropertyFields`
 * and by the shared reader. A file may come from anyone, so every value is
 * checked before the app uses it; anything wrong throws a BuildFileError whose
 * message names where the problem is — `where` is usually the element's id.
 *
 * Imports only buildModelJson.ts, which itself imports nothing but types, so an
 * element type's object-model.ts can import this without creating a
 * loading-order cycle.
 */

import { BuildFileError } from "./buildModelJson";

/** An object read from JSON, with its fields not yet checked. */
export type PropertyFields = Readonly<Record<string, unknown>>;

/** True for a plain JSON object — not null, and not an array. */
export const isJsonObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const fail = (where: string, key: string, expected: string): never => {
  throw new BuildFileError(`${where}: "${key}" must be ${expected}.`);
};

/** A number that is not infinite or NaN. */
export function readNumber(propertyFields: PropertyFields, key: string, where: string): number {
  const value = propertyFields[key];
  if (typeof value !== "number" || !Number.isFinite(value)) fail(where, key, "a number");
  return value as number;
}

/** A whole number, which may be negative. */
export function readWholeNumber(
  propertyFields: PropertyFields,
  key: string,
  where: string,
): number {
  const value = propertyFields[key];
  if (!Number.isSafeInteger(value)) fail(where, key, "a whole number");
  return value as number;
}

/** A whole number of 0 or more — a count. */
export function readCount(propertyFields: PropertyFields, key: string, where: string): number {
  const value = propertyFields[key];
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    fail(where, key, "a whole number of 0 or more");
  }
  return value as number;
}

export function readString(propertyFields: PropertyFields, key: string, where: string): string {
  const value = propertyFields[key];
  if (typeof value !== "string") fail(where, key, "text");
  return value as string;
}

/** True or false, written as JSON's own true and false. */
export function readBoolean(propertyFields: PropertyFields, key: string, where: string): boolean {
  const value = propertyFields[key];
  if (typeof value !== "boolean") fail(where, key, "true or false");
  return value as boolean;
}

/** One of a fixed list of values, such as a form factor id or a length unit. */
export function readOneOf<T extends string>(
  propertyFields: PropertyFields,
  key: string,
  options: readonly T[],
  where: string,
): T {
  const value = propertyFields[key];
  if (typeof value !== "string" || !(options as readonly string[]).includes(value)) {
    fail(where, key, `one of ${options.map((option) => `"${option}"`).join(", ")}`);
  }
  return value as T;
}

/** One of a fixed list of numbers, such as how many dominoes a circle adds. */
export function readNumberOneOf<T extends number>(
  propertyFields: PropertyFields,
  key: string,
  options: readonly T[],
  where: string,
): T {
  const value = propertyFields[key];
  if (typeof value !== "number" || !(options as readonly number[]).includes(value)) {
    fail(where, key, `one of ${options.join(", ")}`);
  }
  return value as T;
}

/** A point `{ x, y }` in millimeters. */
export function readPosition(
  propertyFields: PropertyFields,
  key: string,
  where: string,
): { x: number; y: number } {
  const value = propertyFields[key];
  if (!isJsonObject(value)) fail(where, key, "a position { x, y }");
  const position = value as Record<string, unknown>;
  return {
    x: readNumber(position, "x", `${where} "${key}"`),
    y: readNumber(position, "y", `${where} "${key}"`),
  };
}

/** A list of element ids, such as `children`. Only their form is checked here. */
export function readIdList(propertyFields: PropertyFields, key: string, where: string): string[] {
  const value = propertyFields[key];
  if (!Array.isArray(value) || !value.every((id) => typeof id === "string")) {
    fail(where, key, "a list of element ids");
  }
  return [...(value as string[])];
}

// ── Hex colors ──
//
// The app keeps a color as "#rrggbb"; the file writes the six digits alone
// (spec §4.5, Appendix A).

/** The app's "#rrggbb" as the file writes it: six lowercase digits, no "#". */
export const hexForJson = (appHex: string): string => appHex.replace(/^#/, "").toLowerCase();

/** A six-digit hex color from the file, returned in the app's "#rrggbb" form. */
export function readHexColor(propertyFields: PropertyFields, key: string, where: string): string {
  const value = propertyFields[key];
  if (typeof value !== "string" || !/^[0-9a-fA-F]{6}$/.test(value)) {
    fail(where, key, 'six hexadecimal digits with no "#", like "c8b28a"');
  }
  return `#${(value as string).toLowerCase()}`;
}
