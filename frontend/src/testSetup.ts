/**
 * Runs before every test file (vite.config.ts's `test.setupFiles`).
 *
 * Loads the app store first, in the same order the app itself does (main.tsx
 * reaches it through App.tsx before anything else). The store and the element
 * registry import each other: the registry loads each element type, whose
 * editor imports the store, and the store builds its starting design — which
 * needs the registry — the moment it loads. Entered from the store, the
 * registry finishes loading first and all is well. Entered from the registry,
 * as a test importing it directly would, the store asks a half-loaded registry
 * for a build plane and fails with "createDDObject is not a function".
 */
import "./store";
