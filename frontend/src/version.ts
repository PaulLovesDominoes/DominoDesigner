/**
 * The app's version, e.g. "0.2.0".
 *
 * Written down in exactly one place, the `version` field of
 * frontend/package.json, and stamped in at build time (vite.config.ts's
 * `define`), so the About box and anything else that shows it can never
 * disagree with the release. To change the version, change package.json.
 *
 * Domino Designer is on the 0.x path: the first number stays 0 while the app is
 * still finding its shape, and the second goes up with each release worth
 * telling people about. A saved design will record this as the software that
 * wrote it (see notes/Design Document Format.md, `description.software`).
 */
export const APP_VERSION: string = __APP_VERSION__;
