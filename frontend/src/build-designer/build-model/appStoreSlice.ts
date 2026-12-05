import type { StateCreator } from "zustand";

import type { AppState } from "../../store";
import type { Bounds } from "../../types";
import { createDDObject, type DDObject, type DDObjectType } from "../object-types/registry";
import type { DDObjectId } from "../object-types/base";
import type { BuildPlaneDDObject } from "../object-types/buildPlane/object-model";
import { applyRemoveDDObject } from "../object-types/ddObjectOps";
import { pushUndoEdit } from "../history/appStoreSlice";
import { useDominoDataStore } from "../dominoes/store";
import { useDominoColorMemoryStore } from "../dominoes/colorMemory";
import { useDominoSelectionStore } from "../dominoes/selectionStore";
import {
  createEmptyBuildModel,
  nextDDObjectNumberFor,
  type DesignDescription,
  type BuildModel,
} from "./object-model";

/**
 * The design itself — its description and its element hierarchy — together
 * with the actions that change the hierarchy and the two that move a whole
 * design in and out. The design's domino colors are the one part held
 * elsewhere, in dominoes/colorMemory.ts, because that store's typed arrays are
 * changed in place rather than copied (see the root CLAUDE.md's *State*).
 *
 * Everything else in AppState is view state: how the design is being looked
 * at. View state may point at the design by element id; the design never points
 * at view state. See this folder's CLAUDE.md.
 */
export interface BuildModelSlice {
  /** The design's name, id and dates. Nothing edits it yet besides a load. */
  designDescription: DesignDescription;

  // The build's DDObject hierarchy, indexed by DDObject id. `rootId` is the
  // BuildPlane; each DDObject with children lists their ids in `children`.
  ddObjects: Record<DDObjectId, DDObject>;
  rootId: DDObjectId;
  /**
   * The counter for minting "DDO-n" ids. Not part of the design: a load works
   * it out afresh from the ids present (nextDDObjectNumberFor).
   */
  nextDDObjectNumber: number;

  // Mint a DDObject of `type` under the root, apply `patch`, and open its
  // properties in creating mode. Registry-driven, so any element tool uses it
  // unchanged — the store stays free of per-type creation logic. `region` is
  // the rectangle drawn to make it, kept as store.ts's creationRegion.
  createElement: (type: DDObjectType, patch: Partial<DDObject>, region: Bounds) => void;
  // The single write path for property editors: shallow-merge into a DDObject.
  updateDDObject: (id: DDObjectId, patch: Partial<DDObject>) => void;
  // Delete a DDObject and its descendants. The root plane cannot be deleted.
  removeDDObject: (id: DDObjectId) => void;

  /**
   * The design as it stands, gathered into one value. Its colors are copies,
   * so painting afterwards does not change a build model already read; its
   * DDObjects are shared, which is safe because nothing changes one in place.
   */
  readBuildModel: () => BuildModel;
  /**
   * Replace the design on screen with `design`, and reset every piece of view
   * state that pointed into the old one: selections, domino coloring mode, the
   * properties dialog, undo/redo, the pictures laid over elements. Only
   * KEPT_ACROSS_DESIGN_LOAD survives. Not undoable — the history is part of
   * what it clears.
   *
   * `design`'s color ids must already be this app's inventory numbers.
   */
  loadBuildModel: (design: BuildModel) => void;
}

/**
 * The view state a design load carries over. Everything else goes back to the
 * value the store started with.
 *
 * Kept as a list of what *survives* rather than of what to reset, because the
 * two fail differently. A key forgotten here merely resets — a preference goes
 * back to its default, which is visible and harmless. A key forgotten from a
 * reset list would carry an element id from the old design into the new one,
 * where the same id may well name a different element, and nothing would say
 * so. Add a key here only when it means the same thing whichever design is
 * showing.
 */
const KEPT_ACROSS_DESIGN_LOAD: readonly (keyof AppState)[] = [
  // The bridge to the three.js camera. The canvas registers it once, when it
  // mounts, so going back to the initial null would leave the camera unreachable.
  "cameraApi",

  // The page around the design, which a load doesn't move.
  "screen",
  "helpOpen",
  "helpTopicOverride",

  // The inventory belongs to the user, not to any design: it is the dominoes
  // they own, and every design's color numbers refer to it.
  "inventoryEntries",
  "nextInventoryNumber",
  "inventorySelectedIds",
  "inventorySortColumn",
  "inventorySortDirection",

  // Preferences the user set once and expects to stay set.
  "newElementFormFactor",
  "dominoBrushSizes",
  "colorDistanceId",
  "patchSampleId",
  "ditherId",
  "ditherStrength",
  "imageMapColorScope",
  "imageMapExcludedColorIds",
  "buildPlanOptions",
];

/**
 * StateCreator's first type argument is the whole AppState, so `set`/`get` reach
 * every other slice's members; `api` is the store itself, needed here for
 * getInitialState — zustand's record of every value the store started with.
 */
export const createBuildModelSlice: StateCreator<
  AppState,
  [],
  [],
  BuildModelSlice
> = (set, get, api) => {
  const initialDesign = createEmptyBuildModel();

  return {
    designDescription: initialDesign.description,
    ddObjects: initialDesign.ddObjects,
    rootId: initialDesign.rootId,
    nextDDObjectNumber: nextDDObjectNumberFor(initialDesign.ddObjects),

    createElement: (type, patch, region) =>
      set((s) => {
        const id = `DDO-${s.nextDDObjectNumber}`;
        const element = { ...createDDObject(type, id), ...patch } as DDObject;
        const root = s.ddObjects[s.rootId] as BuildPlaneDDObject;
        return {
          nextDDObjectNumber: s.nextDDObjectNumber + 1,
          ddObjects: {
            ...s.ddObjects,
            [id]: element,
            [root.id]: { ...root, children: [...root.children, id] },
          },
          // Open the dialog straight away, flagged as a creation so Cancel
          // discards the DDObject rather than rolling its properties back.
          editingDDObjectId: id,
          editingSnapshot: element,
          creatingDDObjectId: id,
          creationRegion: region,
          // A fresh creation shouldn't leave a previous selection highlighted.
          selectedDDObjectId: null,
        };
      }),

    updateDDObject: (id, patch) =>
      set((s) => {
        const ddObject = s.ddObjects[id];
        if (!ddObject) return {};
        return {
          ddObjects: { ...s.ddObjects, [id]: { ...ddObject, ...patch } as DDObject },
        };
      }),

    removeDDObject: (id) =>
      set((s) => {
        const result = applyRemoveDDObject(
          s.ddObjects,
          s.rootId,
          s.editingDDObjectId,
          s.selectedDDObjectId,
          s.dominoColoringId,
          id,
        );
        // The build plane is the hierarchy's root; there is nowhere to put its
        // children, so it is undeletable (the row menu greys the entry out too).
        // undefined also covers an id that's already gone — nothing to record.
        if (!result) return {};
        return {
          ...result.patch,
          ...pushUndoEdit(s.undoStack, {
            kind: "delete",
            subtree: result.subtree,
            parentId: result.parentId,
            index: result.index,
          }),
        };
      }),

    readBuildModel: () => {
      const { designDescription, ddObjects, rootId } = get();

      // From color memory rather than from the live domino arrays: memory
      // records every painted domino whether or not the Build Designer is on
      // screen, and every color write keeps it up to date (see
      // dominoes/colorMemory.ts's syncDominoColorMemory).
      const dominoColors: BuildModel["dominoColors"] = {};
      for (const [id, memory] of useDominoColorMemoryStore.getState().entries) {
        // Memory outlives an element whose delete can still be undone; such an
        // element is no longer part of the design.
        if (!ddObjects[id] || memory.colorByCell.size === 0) continue;
        dominoColors[id] = new Map(memory.colorByCell);
      }

      return { description: designDescription, ddObjects, rootId, dominoColors };
    },

    loadBuildModel: (design) => {
      // A mapping run still going would keep writing into whichever element of
      // the new design happens to share its id. Cancelling also puts back what
      // it had painted so far, which is harmless: the old design is about to go.
      get().cancelColorMapping();

      // Empty the three per-domino stores completely, before anything else
      // changes. This is the load-bearing step. Every design numbers its
      // elements from DDO-1, so the old design's DDO-2 and the new one's are
      // different elements under the same id — and a field's modeller, when it
      // rebuilds, reads the dominoes already stored under its id back into color
      // memory (restoreDominoColors). Left in place, the old field's colors would
      // appear on the new one. The pruning subscriptions in main.tsx can't do
      // this: they only free an id once it is absent from ddObjects.
      //
      // The Maps are emptied in place rather than replaced, since those stores
      // promise their Map objects never change; the version counters are
      // replaced, which tells every subscriber to look again.
      useDominoDataStore.getState().dominoes.clear();
      useDominoDataStore.setState({ versions: {} });
      useDominoColorMemoryStore.getState().entries.clear();
      const selectionStore = useDominoSelectionStore.getState();
      selectionStore.entries.clear();
      selectionStore.brushHover.clear();
      useDominoSelectionStore.setState({ versions: {}, hoverVersions: {} });

      // A fresh copy of every element. A field's modeller rebuilds its dominoes
      // only when its DDObject is a different object from last time, so
      // reloading the very build model just read — the same objects — would
      // otherwise rebuild nothing into the stores emptied above.
      const ddObjects: Record<DDObjectId, DDObject> = {};
      for (const [id, ddObject] of Object.entries(design.ddObjects)) {
        ddObjects[id] = { ...ddObject };
      }

      // The colors go into color memory, and the modellers do the rest: each
      // one rebuilds for its new DDObject and restoreDominoColors fills the
      // dominoes from memory — the same route a resize or an undo takes.
      // `lastDDObject` is the element the memory's cell ids were taken against.
      const colorMemory = useDominoColorMemoryStore.getState();
      for (const [id, colorByCell] of Object.entries(design.dominoColors)) {
        const ddObject = ddObjects[id];
        if (!ddObject) continue;
        colorMemory.put(id, { colorByCell: new Map(colorByCell), lastDDObject: ddObject });
      }

      // Every value back to where the store started, then the few that survive
      // a load, then the new design on top. Starting from the initial state is
      // what clears undo/redo, every selection, domino coloring mode, the
      // properties and build plan dialogs and the pictures, without a list of
      // them to fall out of date. The pictures' memory is then freed by
      // initImageMapPruning, which runs on this write.
      const current = get();
      const kept: Partial<Record<keyof AppState, unknown>> = {};
      for (const key of KEPT_ACROSS_DESIGN_LOAD) kept[key] = current[key];
      set({
        ...api.getInitialState(),
        ...(kept as Partial<AppState>),
        designDescription: design.description,
        ddObjects,
        rootId: design.rootId,
        nextDDObjectNumber: nextDDObjectNumberFor(ddObjects),
      });

      // The new build plane may be a different size, so show all of it.
      // Optional-chained for the same reason enterDominoColoring's is: the
      // camera bridge only exists once the canvas has mounted.
      get().cameraApi?.resetZoom();
    },
  };
};
