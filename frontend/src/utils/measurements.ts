import { DEFAULT_FORM_FACTOR_ID, getFormFactorSize } from "../form-factors/registry";

/**
 * Physical measurements shared across the app, in millimeters.
 *
 * A domino's measurements come from its form factor (`form-factors/`), and the
 * Build Designer asks each element for them. Only the Structure Designer, which
 * is built for the default form factor alone, still reads them from here — so
 * this is that form factor's size, not a second copy of it.
 */
export const DOMINO_SIZE = getFormFactorSize(DEFAULT_FORM_FACTOR_ID);

/**
 * A generic position type, typically for handling XY positions on the build plane
 */
export interface Position {
  x: number,
  y: number
};

