import type { StateCreator } from "zustand";

import type { AppState } from "../store";

/**
 * The user's own settings, kept in browser storage (settingsStorage.ts). They
 * belong to the user rather than to any build, so a build being loaded keeps
 * them (build-model/appStoreSlice.ts's KEPT_ACROSS_DESIGN_LOAD).
 */
export interface SettingsSlice {
  /**
   * The name the user goes by, edited on Home (home/YourNameField.tsx). Empty
   * until they set one. It is written into files as the designer of the user's
   * own builds and elements, and only then: see DesignDescription's `designer`
   * (build-model/object-model.ts).
   */
  yourName: string;
  /** Sets Your Name, without the spaces around it. */
  setYourName: (yourName: string) => void;
}

export const createSettingsSlice: StateCreator<AppState, [], [], SettingsSlice> = (set) => ({
  yourName: "",
  setYourName: (yourName) => set({ yourName: yourName.trim() }),
});
