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
  movedToMyDominoes,
  movedToOtherDominoes,
  ownedInventoryEntries,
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
  /**
   * My Dominoes' Duplicate button, called only after its confirm dialog. Each
   * copy goes right after its original, with a new number and GDCID, no
   * shortcut and a count of 0, and the rest copied. A copy is in no build, so
   * its Size can be changed at once — which is how a color gets a second size,
   * since a color a build uses keeps its size.
   */
  duplicateInventoryEntries: (inventoryNumbers: readonly number[]) => void;
  /**
   * My Dominoes' delete (the trash-can button), called only after the confirm
   * dialog: the colours move to Other Dominoes, keeping their numbers and
   * counts, rather than being deleted.
   */
  moveToOtherDominoes: (inventoryNumbers: readonly number[]) => void;
  /** Brings colours from Other Dominoes back into My Dominoes. */
  restoreToMyDominoes: (inventoryNumbers: readonly number[]) => void;
  /**
   * The Other Dominoes tab's trash can: removes colours for good, the only
   * thing that does. The caller has already checked that no stored build uses
   * them (build-model/storage/buildStorage.ts's inventoryNumbersInUse), since
   * every number on a stored build must stay an inventory entry.
   */
  deleteOtherDominoes: (inventoryNumbers: readonly number[]) => void;
  /**
   * Swaps the whole catalog out, for an uploaded CSV. Called only after the
   * confirm dialog, and — like every other action here — records no undo entry:
   * nothing about this screen is undoable, which is why its prompts say so.
   *
   * The counter has to come in alongside the entries rather than be derived
   * here, because it must clear the numbers the *replaced* inventory used as
   * well as the ones arriving (see inventoryCsv.ts's assignInventoryNumbers). Dominoes on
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
        // The defaults follow the colours the user owns, not Other Dominoes.
        const ownedEntries = ownedInventoryEntries(s.inventoryEntries);
        const entry: InventoryEntry = {
          inventoryNumber: s.nextInventoryNumber,
          gdcid: newGdcid(),
          colorName: "New Color",
          color: NEW_ENTRY_COLOR,
          formFactor: modeDefault(ownedEntries, "formFactor", FORM_FACTOR_IDS),
          material: modeDefault(ownedEntries, "material", MATERIAL_OPTIONS),
          finish: modeDefault(ownedEntries, "finish", FINISH_OPTIONS),
          brand: modeDefault(ownedEntries, "brand", BRAND_OPTIONS),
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
    duplicateInventoryEntries: (inventoryNumbers) =>
      set((s) => {
        const duplicating = new Set(inventoryNumbers);
        let nextNumber = s.nextInventoryNumber;
        // Each entry, followed by its copy if it is one being duplicated.
        const inventoryEntries = s.inventoryEntries.flatMap((entry) => {
          if (!duplicating.has(entry.inventoryNumber)) return [entry];
          const copy: InventoryEntry = {
            ...entry,
            inventoryNumber: nextNumber++,
            gdcid: newGdcid(),
            shortcut: "",
            available: 0,
          };
          return [entry, copy];
        });
        return {
          inventoryEntries,
          nextInventoryNumber: nextNumber,
          // As after a delete: the checked rows have been acted on.
          inventorySelectedIds: {},
        };
      }),
    moveToOtherDominoes: (inventoryNumbers) =>
      set((s) => {
        const moving = new Set(inventoryNumbers);
        return {
          inventoryEntries: s.inventoryEntries.map((entry) =>
            moving.has(entry.inventoryNumber) ? movedToOtherDominoes(entry) : entry,
          ),
          // The checked rows have just left the My Dominoes table.
          inventorySelectedIds: {},
        };
      }),
    restoreToMyDominoes: (inventoryNumbers) =>
      set((s) => {
        const restoring = new Set(inventoryNumbers);
        return {
          inventoryEntries: s.inventoryEntries.map((entry) =>
            entry.inOtherDominoes && restoring.has(entry.inventoryNumber) ? movedToMyDominoes(entry) : entry,
          ),
        };
      }),
    deleteOtherDominoes: (inventoryNumbers) =>
      set((s) => {
        const deleting = new Set(inventoryNumbers);
        // Only an entry in Other Dominoes can be deleted, so a stray number
        // naming an owned colour leaves it alone.
        return {
          inventoryEntries: s.inventoryEntries.filter(
            (entry) => !(entry.inOtherDominoes && deleting.has(entry.inventoryNumber)),
          ),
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