/**
 * Keeps the inventory in browser storage (src/storage/database.ts), so it is
 * the same from one visit to the next. It belongs to the user rather than to
 * any build, and every build's colors are its numbers.
 *
 * The inventory is small, so it is kept as one record and rewritten whole.
 */

import { useStore } from "../store";
import { getDatabase, isStorageFullError } from "../storage/database";
import type { InventoryEntry } from "./object-model";

/** The key the user's inventory is kept under: one inventory for now, room for others later. */
const MY_INVENTORY_KEY = "mine";

/** How long after the last edit the inventory is saved, in milliseconds. */
const INVENTORY_SAVE_DELAY_MS = 500;

/**
 * The stored inventory: the entries in their in-memory form, and the counter
 * for the next color's number, which must be kept with them because it never
 * goes back down (see InventorySlice's nextInventoryNumber).
 *
 * If InventoryEntry's shape ever changes, the database's version must go up,
 * with an upgrade step for these records (database.ts). A new optional field
 * whose absence means what old records meant needs neither — `inOtherDominoes`,
 * absent on every colour saved before there were Other Dominoes, is one.
 */
export interface InventoryRecord {
  entries: InventoryEntry[];
  nextInventoryNumber: number;
}

/**
 * Puts the saved inventory into the store, or — on a first visit, with nothing
 * saved — saves the default one the store started with. Called once at
 * startup, before anything is drawn, so the default colors never show in place
 * of the user's own.
 */
export async function loadSavedInventory(): Promise<void> {
  const database = getDatabase();
  if (!database) return;
  const saved = await database.get("inventory", MY_INVENTORY_KEY);
  if (saved) {
    useStore.getState().replaceInventory(saved.entries, saved.nextInventoryNumber);
  } else {
    await saveInventory();
  }
}

/**
 * Starts saving the inventory whenever it changes. Called once at startup,
 * after loadSavedInventory.
 */
export function initInventoryAutosave(): void {
  // The waiting save's timer, while edits are still arriving.
  let pendingSaveTimer: ReturnType<typeof setTimeout> | undefined;
  // Runs the waiting save, if there is one, at once.
  const saveIfWaiting = () => {
    if (pendingSaveTimer === undefined) return;
    clearTimeout(pendingSaveTimer);
    pendingSaveTimer = undefined;
    void saveInventory();
  };

  // Each edit restarts the wait, so a burst of typing is saved once.
  useStore.subscribe((state, previousState) => {
    if (
      state.inventoryEntries === previousState.inventoryEntries &&
      state.nextInventoryNumber === previousState.nextInventoryNumber
    ) {
      return;
    }
    if (pendingSaveTimer !== undefined) clearTimeout(pendingSaveTimer);
    pendingSaveTimer = setTimeout(() => {
      pendingSaveTimer = undefined;
      void saveInventory();
    }, INVENTORY_SAVE_DELAY_MS);
  });

  // Saved straight away if the tab is hidden, as the build is (autosave.ts).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveIfWaiting();
  });
}

/** Writes the inventory as it stands. */
async function saveInventory(): Promise<void> {
  const database = getDatabase();
  if (!database) return;
  const { inventoryEntries, nextInventoryNumber } = useStore.getState();
  try {
    await database.put("inventory", { entries: inventoryEntries, nextInventoryNumber }, MY_INVENTORY_KEY);
  } catch (error) {
    if (!isStorageFullError(error)) console.error("Couldn't save the inventory.", error);
    useStore.getState().setSaveProblem(isStorageFullError(error) ? "storageFull" : "saveFailed");
  }
}
