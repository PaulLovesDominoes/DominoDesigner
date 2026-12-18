/**
 * Keeps the user's settings in browser storage (src/storage/database.ts), so
 * they are the same from one visit to the next. Kept as one small record and
 * rewritten whole, the same way the inventory is (domino-inventory/inventoryStorage.ts).
 */

import { useStore } from "../store";
import { getDatabase, isStorageFullError } from "../storage/database";

/** The key the user's settings are kept under: one user for now. */
const MY_SETTINGS_KEY = "mine";

/**
 * The stored settings. A field added later should be optional, with its
 * absence meaning what records saved before it existed meant; then neither the
 * database's version nor an upgrade step is needed.
 */
export interface SettingsRecord {
  yourName: string;
}

/**
 * Puts the saved settings into the store. Called once at startup, before
 * anything is drawn. On a first visit there is nothing saved, and the store's
 * defaults stand until the user changes something.
 */
export async function loadSavedSettings(): Promise<void> {
  const database = getDatabase();
  if (!database) return;
  const saved = await database.get("settings", MY_SETTINGS_KEY);
  if (saved) useStore.getState().setYourName(saved.yourName);
}

/**
 * Starts saving the settings whenever they change. Called once at startup,
 * after loadSavedSettings. Saved straight away, with no wait for a pause: a
 * setting changes only when an edit is finished, never once per keystroke.
 */
export function initSettingsAutosave(): void {
  useStore.subscribe((state, previousState) => {
    if (state.yourName !== previousState.yourName) void saveSettings();
  });
}

/** Writes the settings as they stand. */
async function saveSettings(): Promise<void> {
  const database = getDatabase();
  if (!database) return;
  const record: SettingsRecord = { yourName: useStore.getState().yourName };
  try {
    await database.put("settings", record, MY_SETTINGS_KEY);
  } catch (error) {
    if (!isStorageFullError(error)) console.error("Couldn't save the settings.", error);
    useStore.getState().setSaveProblem(isStorageFullError(error) ? "storageFull" : "saveFailed");
  }
}
