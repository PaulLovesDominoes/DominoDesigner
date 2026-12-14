/**
 * Saves the open build to browser storage as it changes, rewriting only the
 * records of the elements that changed.
 *
 * How it knows what changed, cheaply:
 * - **An element:** the store is copy-on-write — an edit makes a new object and
 *   never changes the old one — so an element whose object is not the one last
 *   saved has changed. One comparison per element.
 * - **An element's colors:** color memory counts every change to an element's
 *   colors (dominoes/colorMemory.ts's colorChangeCountOf), and this compares
 *   that count with the one at the last save.
 *
 * A changed element has its colors rewritten too, since a resize changes which
 * of its dominoes exist, and only current dominoes are kept (buildRecords.ts).
 *
 * A save waits until changes stop for AUTOSAVE_DELAY_MS, so a drag or a paint
 * stroke is saved once, at the end, not on every frame. Everything one save
 * writes goes in a single transaction, so a crash part-way can't leave an
 * element and its colors out of step.
 */

import { useStore } from "../../../store";
import { getDatabase, isStorageFullError } from "../../../storage/database";
import type { DDObject } from "../../object-types/registry";
import type { DDObjectId } from "../../object-types/base";
import {
  colorChangeCountOf,
  onDominoColorsChanged,
  useDominoColorMemoryStore,
} from "../../dominoes/colorMemory";
import { buildRecordFor, colorsRecordFor, elementRecordFor, type ColorsRecord } from "./buildRecords";

/** How long after the last change a save runs, in milliseconds. */
const AUTOSAVE_DELAY_MS = 1500;

/** What was last written for the open build: the starting point of the next save's comparison. */
export interface SavedBuildBaseline {
  designId: string;
  /** Each element as last saved: the very objects, compared by identity. */
  ddObjectById: ReadonlyMap<DDObjectId, DDObject>;
  /** Each element's color change count when last saved. */
  colorChangeCountById: ReadonlyMap<DDObjectId, number>;
  /** The build's active colors as last saved: the very array, compared by identity. */
  activeColorIds: readonly number[];
}

/** Which records a save must write or delete. */
export interface BuildSavePlan {
  /**
   * Whether the build's active colors have changed. They live in the build's
   * own record, which every save rewrites anyway, so this only stops a save
   * that changes nothing else from being skipped.
   */
  activeColorIdsChanged: boolean;
  /** Elements whose own record is rewritten. */
  changedElementIds: DDObjectId[];
  /** Elements whose colors record is rewritten (or deleted, if they no longer have colors). */
  changedColorsIds: DDObjectId[];
  /** Elements no longer in the build, whose records are deleted. */
  removedElementIds: DDObjectId[];
}

/**
 * Works out which records the next save writes, by comparing the build as it
 * is with what was last saved. Pure, so it can be tested on its own.
 *
 * With no baseline, or a baseline for a different build, everything is
 * written: the build is new to storage, or a different build has been loaded.
 */
export function planBuildSave(
  baseline: SavedBuildBaseline | null,
  designId: string,
  ddObjects: Readonly<Record<DDObjectId, DDObject>>,
  activeColorIds: readonly number[],
  colorChangeCountOfElement: (ddObjectId: DDObjectId) => number,
): BuildSavePlan {
  const allIds = Object.keys(ddObjects);
  if (!baseline || baseline.designId !== designId) {
    return {
      activeColorIdsChanged: true,
      changedElementIds: allIds,
      changedColorsIds: allIds,
      removedElementIds: [],
    };
  }

  const changedElementIds: DDObjectId[] = [];
  const changedColorsIds: DDObjectId[] = [];
  // Each element now in the build: changed if its object isn't the one saved
  // (a new element has none saved), and its colors with it; otherwise its
  // colors alone if their count has moved.
  for (const id of allIds) {
    if (baseline.ddObjectById.get(id) !== ddObjects[id]) {
      changedElementIds.push(id);
      changedColorsIds.push(id);
    } else if (baseline.colorChangeCountById.get(id) !== colorChangeCountOfElement(id)) {
      changedColorsIds.push(id);
    }
  }

  // Each element saved last time that is no longer in the build.
  const removedElementIds: DDObjectId[] = [];
  for (const id of baseline.ddObjectById.keys()) {
    if (!ddObjects[id]) removedElementIds.push(id);
  }

  return {
    // Every change to the list makes a new array (the store is copy-on-write),
    // so comparing the arrays themselves is enough.
    activeColorIdsChanged: baseline.activeColorIds !== activeColorIds,
    changedElementIds,
    changedColorsIds,
    removedElementIds,
  };
}

// ── The running autosave ──

// What was last written; null before the first save.
let savedBaseline: SavedBuildBaseline | null = null;
// The pending save's timer, while changes are still arriving.
let pendingSaveTimer: ReturnType<typeof setTimeout> | undefined;
// Saves run one after another, never two at once: each new one is chained on
// to the end of this. Never rejects, since saveOpenBuild catches its own errors.
let saveChain: Promise<void> = Promise.resolve();

/**
 * Starts saving the open build whenever it changes. Called once at startup
 * (main.tsx), after the database has opened. An explicit call rather than something done when this module loads,
 * for the same loading-order reason as the other init functions there.
 */
export function initBuildAutosave(): void {
  // A change to the elements or the active colors, or a different build loaded.
  useStore.subscribe((state, previousState) => {
    if (
      state.ddObjects !== previousState.ddObjects ||
      state.activeColorIds !== previousState.activeColorIds ||
      state.rootId !== previousState.rootId ||
      state.designDescription.id !== previousState.designDescription.id
    ) {
      scheduleBuildSave();
    }
  });
  // A change to some element's colors.
  onDominoColorsChanged(scheduleBuildSave);
  // Hiding the tab is the one moment browsers reliably announce before a tab
  // may be closed or put to sleep, so whatever is waiting is saved straight away.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flushBuildAutosave();
  });
}

/**
 * Records the build on screen as already saved, as it is now — for a build
 * just opened from storage, so that opening it doesn't write it all back again.
 *
 * `activeColorIdsStored` is false for a build stored before builds had their
 * own active colors: loading gave it every color in the inventory, and that
 * list must be written now, or a color added to the inventory before the next
 * change would wrongly join it when the build is next opened.
 */
export function markOpenBuildAsSaved(activeColorIdsStored: boolean): void {
  const baseline = currentBaseline();
  if (activeColorIdsStored) {
    savedBaseline = baseline;
    return;
  }
  // A new empty array is never the store's own, so the next save sees the
  // active colors as changed and writes them.
  savedBaseline = { ...baseline, activeColorIds: [] };
  scheduleBuildSave();
}

/**
 * Saves anything still waiting, and resolves once every save has finished. Call
 * before loading a different build, so the one on screen is saved first, and
 * before leaving the Build Designer.
 */
export async function flushBuildAutosave(): Promise<void> {
  if (pendingSaveTimer !== undefined) {
    clearTimeout(pendingSaveTimer);
    pendingSaveTimer = undefined;
    saveChain = saveChain.then(saveOpenBuild);
  }
  await saveChain;
}

/**
 * (Re)starts the wait before the next save. Called on every change; also from
 * outside, for a build that should be stored though nothing in it has changed
 * yet — a new one (openBuild.ts).
 */
export function scheduleBuildSave(): void {
  if (pendingSaveTimer !== undefined) clearTimeout(pendingSaveTimer);
  pendingSaveTimer = setTimeout(() => {
    pendingSaveTimer = undefined;
    saveChain = saveChain.then(saveOpenBuild);
  }, AUTOSAVE_DELAY_MS);
}

/** The open build as it stands, as a baseline. */
function currentBaseline(): SavedBuildBaseline {
  const { designDescription, ddObjects, activeColorIds } = useStore.getState();
  const colorChangeCountById = new Map<DDObjectId, number>();
  for (const id of Object.keys(ddObjects)) colorChangeCountById.set(id, colorChangeCountOf(id));
  return {
    designId: designDescription.id,
    ddObjectById: new Map(Object.entries(ddObjects)),
    colorChangeCountById,
    activeColorIds,
  };
}

/** One save: writes what changed since the last, in one transaction. */
async function saveOpenBuild(): Promise<void> {
  const database = getDatabase();
  if (!database) return;

  // Everything is read now, before the first wait, so the save describes one
  // moment; a change arriving while it is being written schedules another.
  const state = useStore.getState();
  const { designDescription, ddObjects, rootId, activeColorIds } = state;
  const designId = designDescription.id;
  const baselineAfterSave = currentBaseline();
  const plan = planBuildSave(savedBaseline, designId, ddObjects, activeColorIds, colorChangeCountOf);
  // Nothing to write — opening a stored build schedules a save, for instance —
  // so the build's `updated` stays when it last really changed.
  if (
    savedBaseline?.designId === designId &&
    !plan.activeColorIdsChanged &&
    plan.changedElementIds.length === 0 &&
    plan.changedColorsIds.length === 0 &&
    plan.removedElementIds.length === 0
  ) {
    return;
  }

  const updated = new Date().toISOString();
  const buildRecord = buildRecordFor({ ...designDescription, updated }, ddObjects, rootId, activeColorIds);
  const elementRecords = plan.changedElementIds.map((id) => elementRecordFor(designId, ddObjects[id]));
  // Each changed element's colors: a record if it has any, otherwise its old
  // record (if there was one) is deleted.
  const colorMemory = useDominoColorMemoryStore.getState();
  const colorsRecords: ColorsRecord[] = [];
  const elementIdsWithoutColors: DDObjectId[] = [];
  for (const id of plan.changedColorsIds) {
    const memory = colorMemory.get(id);
    const colorsRecord = memory ? colorsRecordFor(designId, ddObjects[id], memory.colorByCell) : null;
    if (colorsRecord) colorsRecords.push(colorsRecord);
    else elementIdsWithoutColors.push(id);
  }

  try {
    const transaction = database.transaction(["builds", "elements", "colors"], "readwrite");
    const elementStore = transaction.objectStore("elements");
    const colorsStore = transaction.objectStore("colors");
    void transaction.objectStore("builds").put(buildRecord);
    for (const elementRecord of elementRecords) void elementStore.put(elementRecord);
    for (const colorsRecord of colorsRecords) void colorsStore.put(colorsRecord);
    for (const id of elementIdsWithoutColors) void colorsStore.delete([designId, id]);
    // An element deleted from the build takes its colors with it.
    for (const id of plan.removedElementIds) {
      void elementStore.delete([designId, id]);
      void colorsStore.delete([designId, id]);
    }
    await transaction.done;
  } catch (error) {
    // Nothing was written: the transaction undoes itself on any failure. The
    // baseline stays as it was, so the next save tries all of this again.
    if (!isStorageFullError(error)) console.error("Couldn't save the build.", error);
    useStore.getState().setSaveProblem(isStorageFullError(error) ? "storageFull" : "saveFailed");
    return;
  }

  savedBaseline = baselineAfterSave;
  useStore.getState().setSaveProblem(null);
  // The description's `updated` follows the save, so an export says when the
  // build last changed. Only if the same build is still open. Autosave doesn't
  // watch the description's other fields, so this schedules no further save.
  const descriptionNow = useStore.getState().designDescription;
  if (descriptionNow.id === designId) {
    useStore.setState({ designDescription: { ...descriptionNow, updated } });
  }
}
