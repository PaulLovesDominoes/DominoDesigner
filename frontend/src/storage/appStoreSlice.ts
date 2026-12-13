import type { StateCreator } from "zustand";

import type { AppState } from "../store";

/** What has gone wrong with saving, for the notice that says so (components/StorageNotice.tsx). */
export type SaveProblem =
  /** The browser's storage for this site is full; a save was refused and nothing was written. */
  | "storageFull"
  /** A save failed for some other reason; the details are in the console. */
  | "saveFailed";

/**
 * Whether the app can save to browser storage (src/storage/database.ts), and
 * whether the last save worked. Both are about this browser, not about any one
 * build, so a build being loaded keeps them (build-model/appStoreSlice.ts's
 * KEPT_ACROSS_DESIGN_LOAD).
 */
export interface StorageSlice {
  /**
   * Whether the database opened at startup. False until then, and for the
   * whole session if it couldn't be — the app runs, but saves nothing.
   */
  storageAvailable: boolean;
  setStorageAvailable: (storageAvailable: boolean) => void;
  /** The last save's failure, or null once a save has worked again. */
  saveProblem: SaveProblem | null;
  setSaveProblem: (saveProblem: SaveProblem | null) => void;
}

export const createStorageSlice: StateCreator<AppState, [], [], StorageSlice> = (set) => ({
  storageAvailable: false,
  setStorageAvailable: (storageAvailable) => set({ storageAvailable }),
  saveProblem: null,
  // Compared first, since every successful save reports null.
  setSaveProblem: (saveProblem) => set((s) => (s.saveProblem === saveProblem ? {} : { saveProblem })),
});
