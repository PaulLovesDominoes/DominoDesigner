import type { StateCreator } from "zustand";

import type { AppState } from "../store";
import { FORM_FACTOR_IDS } from "../form-factors/registry";
import {
  createSeedInventory,
  modeDefault,
  nextInventoryNumberFor,
  MATERIAL_OPTIONS,
  FINISH_OPTIONS,
  BRAND_OPTIONS,
  NEW_ENTRY_COLOR,
  newGdcid,
  withDefaultGdcidChecked,
  type InventoryEntry,
  type InventorySortColumn,
} from "./object-model";

/**
 * The Domino Inventory screen's slice of the app store (store.ts's AppState),
 * as opposed to a store of its own: `applyColorToSelectedDominoes` resolves a
 * swatch to a inventoryNumber by reading `inventoryEntries` directly off the same
 * state, and colorLookupStore.ts subscribes to it there. Splitting it out into
 * a separate store would turn both of those into cross-store reads for no gain
 * — this is ordinary copy-on-write state, so it doesn't meet the bar that makes
 * dominoes/store.ts a justified exception (see CLAUDE.md's "State" section).
 */
export interface InventorySlice {
  // ---- Domino Inventory (Domino Inventory screen) ----
  // A flat catalog of domino *types*, distinct from the placed-domino SoA data
  // in dominoes/store.ts. Small (dozens of rows), not performance-sensitive,
  // so it's a plain array here rather than a Record<id, Entry> — unlike
  // ddObjects, nothing here needs O(1) id-keyed lookup or parent/child
  // bookkeeping. Starts as the default colors; the user's own, if saved, are
  // put in at startup (inventoryStorage.ts).
  inventoryEntries: InventoryEntry[];
  /**
   * The number the next new inventory entry gets. It only ever goes up — deleting
   * a colour never hands its number back — because dominoes on the build plane
   * hold colour numbers, and a reissued number would recolour them. That makes
   * it state in its own right rather than something derivable from the entries,
   * so it is what any future saved inventory must store alongside them.
   */
  nextInventoryNumber: number;
  // Prepend a new entry at the top with the spec's defaults; dropdown fields
  // default to the current mode across existing entries.
  addInventoryEntry: () => void;
  // The single write path for inline cell edits.
  updateInventoryEntry: (inventoryNumber: number, patch: Partial<InventoryEntry>) => void;
  // Bulk delete (the trash-can button), called only after the confirm dialog.
  removeInventoryEntries: (inventoryNumbers: readonly number[]) => void;
  /**
   * Swaps the whole catalog out, for an uploaded CSV. Called only after the
   * confirm dialog, and — like every other action here — records no undo entry:
   * nothing about this screen is undoable, which is why its prompts say so.
   *
   * The counter has to come in alongside the entries rather than be derived
   * here, because it must clear the numbers the *replaced* inventory used as
   * well as the ones arriving (see inventoryCsv.ts's resolveIds). Dominoes on
   * the build plane hold colour numbers, so reissuing one to a different colour
   * would recolour them.
   */
  replaceInventory: (entries: InventoryEntry[], nextNumber: number) => void;
  /**
   * Puts new colours at the top of the inventory, for the colours a design
   * import adds. The entries arrive already numbered by the code that worked
   * out what to add, which is why the counter value following them comes in
   * beside them. Records no undo entry, like the rest of this slice.
   */
  addInventoryEntries: (entries: readonly InventoryEntry[], nextNumber: number) => void;

  // The inventory numbers of the rows checked in the Select column, for bulk delete.
  inventorySelectedIds: Record<number, true>;
  toggleInventorySelected: (inventoryNumber: number) => void;
  // Used by the Select column header's select-all/none checkbox.
  setAllInventorySelected: (inventoryNumbers: readonly number[], selected: boolean) => void;

  // Single active sort key + direction; null column = unsorted (seed/insertion order).
  inventorySortColumn: InventorySortColumn | null;
  inventorySortDirection: "asc" | "desc";
  // Clicking a header: same column reverses direction, a different column
  // sorts by it ascending.
  setInventorySort: (column: InventorySortColumn) => void;
}

/**
 * StateCreator's first type argument is the *whole* AppState, not just this
 * slice — that's what types `set`/`get` against every other slice's members, so
 * inventory actions could read app state outside this file without any
 * plumbing. The last argument narrows what this creator must return, so
 * dropping a member here is a type error rather than a runtime hole.
 */
export const createInventorySlice: StateCreator<AppState, [], [], InventorySlice> = (set) => {
  // Held in a local so the counter can be derived from the seed rather than
  // restated as a literal, which would drift the moment a seed row is added.
  const seedEntries = createSeedInventory();

  return {
    inventoryEntries: seedEntries,
    nextInventoryNumber: nextInventoryNumberFor(seedEntries),
    addInventoryEntry: () =>
      set((s) => {
        const entry: InventoryEntry = {
          inventoryNumber: s.nextInventoryNumber,
          gdcid: newGdcid(),
          colorName: "New Color",
          color: NEW_ENTRY_COLOR,
          formFactor: modeDefault(s.inventoryEntries, "formFactor", FORM_FACTOR_IDS),
          material: modeDefault(s.inventoryEntries, "material", MATERIAL_OPTIONS),
          finish: modeDefault(s.inventoryEntries, "finish", FINISH_OPTIONS),
          brand: modeDefault(s.inventoryEntries, "brand", BRAND_OPTIONS),
          available: 0,
          shortcut: "",
          notes: "",
        };
        return {
          inventoryEntries: [entry, ...s.inventoryEntries],
          nextInventoryNumber: s.nextInventoryNumber + 1,
        };
      }),
    updateInventoryEntry: (inventoryNumber, patch) =>
      set((s) => ({
        // An edit that changes a default colour into something else also takes
        // away its default GDCID (see isAlteredDefaultColor).
        inventoryEntries: s.inventoryEntries.map((e) =>
          e.inventoryNumber === inventoryNumber ? withDefaultGdcidChecked({ ...e, ...patch }) : e,
        ),
      })),
    removeInventoryEntries: (inventoryNumbers) =>
      set((s) => {
        const doomed = new Set(inventoryNumbers);
        return {
          inventoryEntries: s.inventoryEntries.filter((e) => !doomed.has(e.inventoryNumber)),
          inventorySelectedIds: {},
        };
      }),
    replaceInventory: (entries, nextNumber) =>
      set(() => ({
        inventoryEntries: entries,
        nextInventoryNumber: nextNumber,
        // The checked ids named rows that no longer exist.
        inventorySelectedIds: {},
      })),
    addInventoryEntries: (entries, nextNumber) =>
      set((s) => ({
        inventoryEntries: [...entries, ...s.inventoryEntries],
        nextInventoryNumber: Math.max(s.nextInventoryNumber, nextNumber),
      })),

    inventorySelectedIds: {},
    toggleInventorySelected: (inventoryNumber) =>
      set((s) => {
        const next = { ...s.inventorySelectedIds };
        if (next[inventoryNumber]) delete next[inventoryNumber];
        else next[inventoryNumber] = true;
        return { inventorySelectedIds: next };
      }),
    setAllInventorySelected: (inventoryNumbers, selected) =>
      set(() => {
        if (!selected) return { inventorySelectedIds: {} };
        const next: Record<number, true> = {};
        for (const inventoryNumber of inventoryNumbers) next[inventoryNumber] = true;
        return { inventorySelectedIds: next };
      }),

    inventorySortColumn: null,
    inventorySortDirection: "asc",
    setInventorySort: (column) =>
      set((s) =>
        s.inventorySortColumn === column
          ? { inventorySortDirection: s.inventorySortDirection === "asc" ? "desc" : "asc" }
          : { inventorySortColumn: column, inventorySortDirection: "asc" },
      ),
  };
};