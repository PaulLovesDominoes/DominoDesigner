import type { DominoSize, FormFactorDefinition, SpacingPreset } from "./base";

// ── Measurements ──
//
// Each is a named constant so the definitions below can derive their spacings
// from it, rather than restating a thickness as a bare number.

const PRO_SIZE: DominoSize = { length: 48, width: 24, thickness: 7.5 };
const CENTENNIAL_SIZE: DominoSize = { length: 42.4, width: 21.4, thickness: 9.2 };
const LION_SIZE: DominoSize = { length: 49, width: 24.5, thickness: 10.7 };
const KPLANK_SIZE: DominoSize = { length: 120, width: 24, thickness: 7.5 };
const PLANK_SIZE: DominoSize = { length: 117, width: 23.4, thickness: 7.8 };
const MINI_SIZE: DominoSize = { length: 24, width: 12, thickness: 4 };
const MICRO_SIZE: DominoSize = { length: 10, width: 5, thickness: 2 };

// ── Spacing rules ──

/**
 * The clear gap that gives dominoes `pitch` mm apart, centre to centre. Builders
 * quote a template's spacing that way, while a field stores the gap, so the
 * domino's own thickness comes off. Rounded to a thousandth of a mm so the
 * subtraction's floating-point residue never shows up in a number field.
 */
const gapFromPitch = (pitch: number, size: DominoSize) =>
  Math.round((pitch - size.thickness) * 1000) / 1000;

/**
 * The default for a form factor with no template of its own: dominoes two and a
 * half thicknesses apart, centre to centre, which leaves one and a half
 * thicknesses of clear gap.
 */
const defaultGap = (size: DominoSize) => 1.5 * size.thickness;

/**
 * Pro's templates. Planks share them: they are rarely laid out to a template,
 * but these work physically.
 */
const PRO_SPACING_PRESETS: readonly SpacingPreset[] = [
  { name: "Lego", value: 8 },
  { name: "H5", value: 8.5 },
  { name: "H5-Disney", value: 12.5 },
  { name: "Bulk", value: 12.75 },
];

const CENTENNIAL_TEMPLATE_PITCH = 18.4;
const LION_TEMPLATE_PITCH = 24.5;

// ── Register form factors here ──
//
// Adding one is an entry in this map. The order here is the order every Size
// dropdown and column lists them in. Every field's default row spacing is one
// domino thickness of clear space, as it has always been for pro.
export const FORM_FACTORS = {
  "dd:pro": {
    id: "dd:pro",
    label: "Pro",
    size: PRO_SIZE,
    spacingPresets: PRO_SPACING_PRESETS,
    defaultSpacing: { row: PRO_SIZE.thickness, domino: PRO_SPACING_PRESETS[0].value },
  },
  "dd:centennial": {
    id: "dd:centennial",
    label: "Centennial",
    size: CENTENNIAL_SIZE,
    spacingPresets: [
      { name: "Standard", value: gapFromPitch(CENTENNIAL_TEMPLATE_PITCH, CENTENNIAL_SIZE) },
    ],
    defaultSpacing: {
      row: CENTENNIAL_SIZE.thickness,
      domino: gapFromPitch(CENTENNIAL_TEMPLATE_PITCH, CENTENNIAL_SIZE),
    },
  },
  "dd:lion": {
    id: "dd:lion",
    label: "Lion",
    size: LION_SIZE,
    spacingPresets: [{ name: "Standard", value: gapFromPitch(LION_TEMPLATE_PITCH, LION_SIZE) }],
    defaultSpacing: {
      row: LION_SIZE.thickness,
      domino: gapFromPitch(LION_TEMPLATE_PITCH, LION_SIZE),
    },
  },
  "dd:kplank": {
    id: "dd:kplank",
    // Kinetic Plank, shortened so it fits the inventory's Size column.
    label: "K-Plank",
    size: KPLANK_SIZE,
    spacingPresets: PRO_SPACING_PRESETS,
    defaultSpacing: { row: KPLANK_SIZE.thickness, domino: defaultGap(KPLANK_SIZE) },
  },
  "dd:plank": {
    id: "dd:plank",
    label: "Plank",
    size: PLANK_SIZE,
    spacingPresets: PRO_SPACING_PRESETS,
    defaultSpacing: { row: PLANK_SIZE.thickness, domino: defaultGap(PLANK_SIZE) },
  },
  "dd:mini": {
    id: "dd:mini",
    label: "Mini",
    size: MINI_SIZE,
    spacingPresets: [],
    defaultSpacing: { row: MINI_SIZE.thickness, domino: defaultGap(MINI_SIZE) },
  },
  "dd:micro": {
    id: "dd:micro",
    label: "Micro",
    size: MICRO_SIZE,
    spacingPresets: [],
    defaultSpacing: { row: MICRO_SIZE.thickness, domino: defaultGap(MICRO_SIZE) },
  },
} satisfies Record<string, FormFactorDefinition>;

/** Union of every registered form factor's `dd:` id. */
export type FormFactorId = keyof typeof FORM_FACTORS;

/** Every form factor id, in the order they are listed to the user. */
export const FORM_FACTOR_IDS = Object.keys(FORM_FACTORS) as FormFactorId[];

/**
 * The form factor a domino is when nothing says otherwise. The Structure
 * Designer is built for it alone, and a domino-producing element type that
 * declares no `dominoSize` draws it.
 */
export const DEFAULT_FORM_FACTOR_ID: FormFactorId = "dd:pro";

export const getFormFactor = (id: FormFactorId): FormFactorDefinition => FORM_FACTORS[id];

export const getFormFactorSize = (id: FormFactorId): DominoSize => FORM_FACTORS[id].size;

export const getFormFactorLabel = (id: FormFactorId): string => FORM_FACTORS[id].label;
