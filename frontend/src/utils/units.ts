/**
 * Display-unit conversion for numeric property fields. Kept separate from
 * form-factors/ (the domino's own physical size) — this is purely about how a
 * value the user typed gets converted to/from the millimetres every DDObject
 * stores internally.
 */

export type LengthUnit = "mm" | "m" | "ft" | "in";
export const DEFAULT_DISPLAY_UNIT = "m";

const MM_PER_UNIT: Record<LengthUnit, number> = {
  mm: 1,
  m: 1000,
  ft: 304.8,
  in: 25.4,
};

export const UNIT_OPTIONS: LengthUnit[] = ["mm", "m", "ft", "in"];

/** Stepper increment for each unit, in that unit's own scale. */
export const UNIT_STEP: Record<LengthUnit, number> = {
  mm: 100,
  ft: 0.25,
  m: 0.1,
  in: 6,
};

/**
 * A finer stepper increment for short lengths, such as a heck wall's gap to the
 * floor or its trigger board height, where UNIT_STEP jumps too far. Each must
 * be a whole number of UNIT_PRECISION's decimal places, or stepping would
 * round off the grid; that is why the feet step can't be exactly an inch.
 */
export const FINE_UNIT_STEP: Record<LengthUnit, number> = {
  mm: 10,
  ft: 0.1,
  m: 0.01,
  in: 1,
};

/** Decimal places a display value is rounded to, per unit. */
const UNIT_PRECISION: Record<LengthUnit, number> = {
  mm: 0,
  m: 3,
  ft: 2,
  in: 1,
};

export const toMm = (value: number, unit: LengthUnit) => value * MM_PER_UNIT[unit];

export const fromMm = (mm: number, unit: LengthUnit) => mm / MM_PER_UNIT[unit];

/**
 * Round a *display* value to the unit's precision (see UNIT_PRECISION). Only
 * ever applied when reformatting for the user (e.g. after a unit switch or an
 * arrow-key step) — never applied to the canonical stored millimetre value,
 * and never to freely-typed input.
 *
 * `minDecimals` asks for more places than the unit's usual precision where a
 * caller needs them (a heck wall's lengths, measured to the quarter inch); a
 * unit already showing that many or more is unchanged.
 */
export const roundDisplay = (value: number, unit: LengthUnit, minDecimals = 0) => {
  const factor = 10 ** Math.max(UNIT_PRECISION[unit], minDecimals);
  return Math.round(value * factor) / factor;
};

/** The finest fraction of an inch formatLength shows, as the number of parts an inch is split into. */
const INCH_FRACTION_PARTS = 8;
const INCHES_PER_FOOT = 12;

/** The greatest common divisor of two whole numbers, for putting a fraction in its lowest terms. */
function greatestCommonDivisor(first: number, second: number): number {
  return second === 0 ? first : greatestCommonDivisor(second, first % second);
}

/**
 * A count of fractional inch parts written as whole inches and a fraction in
 * lowest terms: with eighths, 27 parts is `3 3/8`, 28 is `3 1/2`, 24 is `3`.
 */
function wholeAndFractionalInches(inchParts: number): string {
  const wholeInches = Math.floor(inchParts / INCH_FRACTION_PARTS);
  const leftoverParts = inchParts % INCH_FRACTION_PARTS;
  if (leftoverParts === 0) return `${wholeInches}`;
  const divisor = greatestCommonDivisor(leftoverParts, INCH_FRACTION_PARTS);
  const fraction = `${leftoverParts / divisor}/${INCH_FRACTION_PARTS / divisor}`;
  return wholeInches === 0 ? fraction : `${wholeInches} ${fraction}`;
}

/**
 * A length as inches and a fraction, to the nearest INCH_FRACTION_PARTS-th of
 * an inch, with no inch mark (`87 3/8`), for a list whose heading names the unit.
 */
export function inchesAndFraction(mm: number): string {
  return wholeAndFractionalInches(Math.round(fromMm(mm, "in") * INCH_FRACTION_PARTS));
}

/**
 * A length for reading rather than editing, written the way a builder working
 * in `unit` would write it:
 *
 * - metres to the centimetre, always with both decimals (`2.40 m`), so the
 *   figure doesn't change width as it is dragged;
 * - feet as feet, inches and a fraction of an inch (`7' 3 1/2"`);
 * - inches as inches and a fraction (`87 3/8"`);
 * - millimetres whole (`2400 mm`).
 *
 * The fraction is to the nearest INCH_FRACTION_PARTS-th of an inch, in lowest
 * terms. Feet and inches are rounded to it before being split up, so a length
 * a hair under a whole foot reads `8' 0"` rather than `7' 12"`.
 */
export function formatLength(mm: number, unit: LengthUnit): string {
  switch (unit) {
    case "m":
      return `${fromMm(mm, "m").toFixed(2)} m`;
    case "mm":
      return `${Math.round(mm)} mm`;
    case "in":
      return `${inchesAndFraction(mm)}"`;
    case "ft": {
      const inchParts = Math.round(fromMm(mm, "in") * INCH_FRACTION_PARTS);
      const partsPerFoot = INCHES_PER_FOOT * INCH_FRACTION_PARTS;
      const wholeFeet = Math.floor(inchParts / partsPerFoot);
      return `${wholeFeet}' ${wholeAndFractionalInches(inchParts % partsPerFoot)}"`;
    }
  }
}

/**
 * An area given in square millimetres, in `unit` squared: to two decimals for
 * metres and feet, whole for inches and millimetres, whose squares are small
 * enough that decimals would only be noise.
 */
export function formatArea(squareMm: number, unit: LengthUnit): string {
  const squareUnits = squareMm / toMm(1, unit) ** 2;
  const decimals = unit === "m" || unit === "ft" ? 2 : 0;
  return `${squareUnits.toFixed(decimals)} ${unit}²`;
}

export const roundMmToDisplayToMm =(value: number, unit: LengthUnit) => {
  return toMm(roundDisplay(fromMm(value,unit),unit),unit);
}

/**
 * Snap to the next/previous multiple of `steps[unit]` (UNIT_STEP unless the
 * caller passes FINE_UNIT_STEP) from `value`,
 * matching native <input type=number step> semantics: floor-then-+1 going
 * up, ceil-then--1 going down. That means an off-grid value (e.g. 1.52 with a
 * 0.1 step) always lands on the nearest grid line in the direction of travel
 * (1.6), rather than value + step (1.62). The epsilon guards against
 * `value / step` landing a hair off an integer due to float error and
 * flipping the floor/ceil to the wrong side.
 */
const STEP_EPSILON = 1e-9;

export const stepValue = (
  value: number,
  unit: LengthUnit,
  direction: 1 | -1,
  steps: Record<LengthUnit, number> = UNIT_STEP,
) => {
  const step = steps[unit];
  const ratio = value / step;
  const index =
    direction === 1
      ? Math.floor(ratio + STEP_EPSILON) + 1
      : Math.ceil(ratio - STEP_EPSILON) - 1;
  return roundDisplay(index * step, unit);
};