/**
 * A form factor is a kind of domino — pro, mini, plank and so on — and
 * everything about a domino that follows from which kind it is: its measurements,
 * the spacing templates that suit it, and the spacing a new field of them starts
 * with. The user interface calls it the domino's "Size"; the code and the
 * design document format call it `formFactor`, and keep "size" for the
 * measurements alone.
 *
 * This folder sits at the top of `src/` rather than inside a designer because
 * the inventory, the Build Designer and the Structure Designer all need it. It
 * holds data only and imports nothing from either designer.
 */

/**
 * A domino's measurements in mm. Dominoes are set up **standing**, so `length`
 * runs vertically (three.js +Z) and the piece occupies a `width` x `thickness`
 * footprint on the build plane.
 *
 * Which horizontal axis takes `width` and which takes `thickness` depends on the
 * domino's orientation within its element, so those are named for what they are
 * rather than as X/Y.
 */
export interface DominoSize {
  /** vertical extent when standing (three.js Z) */
  length: number;
  /** the broad face's horizontal extent */
  width: number;
  /** the thin horizontal extent */
  thickness: number;
}

/**
 * A named spacing offered by a field's Template dropdown. `value` is the clear gap
 * between neighbouring dominoes in a row, in mm — what a field's `dominoSpacing`
 * stores — not the centre-to-centre distance.
 */
export interface SpacingPreset {
  name: string;
  value: number;
}

export interface FormFactorDefinition {
  /** The `dd:` id, matching the key this definition is registered under. */
  id: string;
  /** What the user sees, e.g. in the Size column and dropdown. */
  label: string;
  size: DominoSize;
  /** The Template dropdown's choices. Empty for a form factor that has none. */
  spacingPresets: readonly SpacingPreset[];
  /** The clear gaps a new field of this form factor starts with, in mm. */
  defaultSpacing: { row: number; domino: number };
}
