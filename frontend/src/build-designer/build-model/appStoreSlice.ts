import type { StateCreator } from "zustand";

import type { AppState } from "../../store";
import type { Bounds } from "../../types";
import { createDDObject, type DDObject, type DDObjectType } from "../object-types/registry";
import type { DDObjectId } from "../object-types/base";
import { DEFAULT_BUILD_NAME, type BuildPlaneDDObject } from "../object-types/buildPlane/object-model";
import { applyRemoveDDObject } from "../object-types/ddObjectOps";
import { pushUndoEdit, withCameraShiftAdded } from "../history/appStoreSlice";
import { useDominoDataStore } from "../dominoes/store";
import { useDominoColorMemoryStore } from "../dominoes/colorMemory";
import { useDominoSelectionStore } from "../dominoes/selectionStore";
import type { FormFactorId } from "../../form-factors/registry";
import {
  colorIdsOnCurrentDominoes,
  colorIdsUsedIn,
  createEmptyBuildModel,
  nextDDObjectNumberFor,
  resolveActiveColorIds,
  type DesignDescription,
  type BuildModel,
} from "./object-model";
import { mergeElements } from "./elementSubtree";
import { resizedBuildPlane } from "./buildPlaneResize";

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
  /**
   * The design's id, dates and designer. A load replaces it. The design's name
   * is not here: it is the build plane's name (see renameBuild).
   */
  designDescription: DesignDescription;
  /**
   * Gives the build a new name — the one at the top of the sidebar, which also
   * names an exported file. A build's name is its build plane's name, so this
   * renames the root DDObject. Surrounding spaces are dropped, and a name left
   * empty becomes DEFAULT_BUILD_NAME, since a build must be called something.
   *
   * Recorded for undo, as a `properties` edit of the build plane. It has to be:
   * undo stores whole DDObjects, so an unrecorded rename would be quietly put
   * back by undoing an earlier resize of the plane, whose snapshot holds the
   * old name. It leaves `updated` alone, which belongs to saving (step 9 of the
   * save-and-share plan).
   */
  renameBuild: (name: string) => void;
  /**
   * Gives an element a new name — the sidebar's rename in place. Surrounding
   * spaces are dropped, and a name left empty changes nothing, so the element
   * keeps the name it had. Recorded for undo as a `properties` edit, for the
   * same reason renameBuild is.
   */
  renameDDObject: (ddObjectId: DDObjectId, name: string) => void;
  /**
   * Resizes the build plane to `requested`, the rectangle a drag on one of its
   * handles ended at, in the plane's present coordinates (so negative x or y
   * for a drag out past the west or south edge). See buildPlaneResize.ts: the
   * plane never shrinks through an element, and a west or south change moves
   * every element the other way to keep the plane's corner at 0,0. The view
   * is panned by the same distance (pendingCameraShift), so nothing jumps on
   * screen.
   *
   * Recorded for undo as one `replaceDDObjects` step. Does nothing, and records
   * nothing, when the plane ends up the size it was.
   */
  resizeBuildPlane: (requested: Bounds) => void;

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
  /**
   * Add the elements `topLevelIds` names from `incoming`, with everything
   * beneath them and their colors, to the build on screen — the import
   * wizard's "Add elements to current build". They get new ids, keep their
   * positions, and the build plane grows to hold them (elementSubtree.ts's
   * mergeElements).
   *
   * Unlike loadBuildModel this keeps the view as it is, and is undoable, as one
   * `addElements` step. `incoming`'s color ids must already be this app's
   * inventory numbers; the ones its dominoes use become active in the build.
   */
  addElementsToBuild: (incoming: BuildModel, topLevelIds: readonly DDObjectId[]) => void;

  /**
   * The inventory colors this build offers for coloring, as inventory numbers,
   * sorted. Part of the design (BuildModel.activeColorIds), but not undoable,
   * any more than an inventory edit is: making a color active or not changes no
   * domino. A loaded design's "all" has been turned into a list by the time it
   * gets here, so a color added to the inventory later starts inactive.
   */
  activeColorIds: number[];
  /**
   * Makes one color active in this build, or not. Dominoes already painted it
   * keep it; it just stops being offered. If it was the selected swatch — the
   * color a brush lays down — the selection is cleared, so a brush can't go on
   * painting a color the panel no longer shows.
   */
  setColorActive: (inventoryNumber: number, active: boolean) => void;
  /**
   * Makes every inventory color of `formFactor` active, or none of them — the
   * swatch panel's Activate All and Deactivate All, which act on the colors of
   * the element being colored.
   */
  setAllColorsActive: (formFactor: FormFactorId, active: boolean) => void;
  /**
   * Of the inventory colors of `formFactor`, makes active exactly those the
   * build's dominoes are painted with now, and every other one inactive — the
   * swatch panel's Activate Only In Use. Other form factors' colors are left
   * alone, as Activate All and Deactivate All leave them.
   */
  activateOnlyColorsInUse: (formFactor: FormFactorId) => void;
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

  // Whether this browser can save, which no build changes (storage/appStoreSlice.ts).
  "storageAvailable",
  "saveProblem",

  // The user's own settings (settings/appStoreSlice.ts).
  "yourName",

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
    // Empty rather than the initial design's "all": the inventory slice can't be
    // read while the store is still being built. Nothing shows this design —
    // the Build Designer is only entered by opening a build, which loads one.
    activeColorIds: [],

    setColorActive: (inventoryNumber, active) =>
      set((s) => {
        const isActive = s.activeColorIds.includes(inventoryNumber);
        if (isActive === active) return {};
        const activeColorIds = active
          ? [...s.activeColorIds, inventoryNumber].sort((first, second) => first - second)
          : s.activeColorIds.filter((colorId) => colorId !== inventoryNumber);
        // An inventory color's swatch id is its inventory number.
        const swatchWasThisColor = s.dominoSelectedSwatchId === inventoryNumber;
        return {
          activeColorIds,
          ...(!active && swatchWasThisColor ? { dominoSelectedSwatchId: null } : {}),
        };
      }),

    setAllColorsActive: (formFactor, active) =>
      set((s) => {
        // The inventory numbers of every color in this form factor.
        const formFactorColorIds = new Set(
          s.inventoryEntries.filter((entry) => entry.formFactor === formFactor).map((entry) => entry.inventoryNumber),
        );
        // Every other form factor's active colors stay as they are.
        const otherColorIds = s.activeColorIds.filter((colorId) => !formFactorColorIds.has(colorId));
        const activeColorIds = active
          ? [...otherColorIds, ...formFactorColorIds].sort((first, second) => first - second)
          : otherColorIds;
        // The selected swatch goes if it was one of the colors just made
        // inactive. An inventory color's swatch id is its inventory number.
        const selectedColorDeactivated =
          !active &&
          typeof s.dominoSelectedSwatchId === "number" &&
          formFactorColorIds.has(s.dominoSelectedSwatchId);
        return {
          activeColorIds,
          ...(selectedColorDeactivated ? { dominoSelectedSwatchId: null } : {}),
        };
      }),

    activateOnlyColorsInUse: (formFactor) => {
      // Read before the set: readBuildModel reads color memory, and calling it
      // from inside set's updater would read the store mid-write.
      const { ddObjects, dominoColors } = get().readBuildModel();
      const colorIdsInUse = new Set(colorIdsOnCurrentDominoes(ddObjects, dominoColors));
      set((s) => {
        // The inventory numbers of every color in this form factor.
        const formFactorColorIds = new Set(
          s.inventoryEntries.filter((entry) => entry.formFactor === formFactor).map((entry) => entry.inventoryNumber),
        );
        // Every other form factor's active colors stay as they are; of this
        // one's, only those in use.
        const otherColorIds = s.activeColorIds.filter((colorId) => !formFactorColorIds.has(colorId));
        const formFactorColorIdsInUse = [...formFactorColorIds].filter((colorId) => colorIdsInUse.has(colorId));
        const activeColorIds = [...otherColorIds, ...formFactorColorIdsInUse].sort((first, second) => first - second);
        // The selected swatch goes if its color was just made inactive. An
        // inventory color's swatch id is its inventory number.
        const selectedSwatchId = s.dominoSelectedSwatchId;
        const selectedColorDeactivated =
          typeof selectedSwatchId === "number" &&
          formFactorColorIds.has(selectedSwatchId) &&
          !colorIdsInUse.has(selectedSwatchId);
        return {
          activeColorIds,
          ...(selectedColorDeactivated ? { dominoSelectedSwatchId: null } : {}),
        };
      });
    },

    renameBuild: (name) =>
      set((s) => {
        const planeBefore = s.ddObjects[s.rootId];
        const newName = name.trim() || DEFAULT_BUILD_NAME;
        // Nothing to record when the name is unchanged, as with a properties
        // dialog saved with no edits.
        if (!planeBefore || planeBefore.name === newName) return {};
        const planeAfter = { ...planeBefore, name: newName };
        return {
          ddObjects: { ...s.ddObjects, [s.rootId]: planeAfter },
          ...pushUndoEdit(s.undoStack, { kind: "properties", before: planeBefore, after: planeAfter }),
        };
      }),

    renameDDObject: (ddObjectId, name) =>
      set((s) => {
        const ddObjectBefore = s.ddObjects[ddObjectId];
        const newName = name.trim();
        // Nothing to record for an empty name or an unchanged one.
        if (!ddObjectBefore || newName === "" || ddObjectBefore.name === newName) return {};
        const ddObjectAfter = { ...ddObjectBefore, name: newName };
        return {
          ddObjects: { ...s.ddObjects, [ddObjectId]: ddObjectAfter },
          ...pushUndoEdit(s.undoStack, { kind: "properties", before: ddObjectBefore, after: ddObjectAfter }),
        };
      }),

    resizeBuildPlane: (requested) => {
      const s = get();
      const planeBefore = s.ddObjects[s.rootId] as BuildPlaneDDObject | undefined;
      if (!planeBefore) return;
      const children = (planeBefore.children ?? [])
        .map((childId) => s.ddObjects[childId])
        .filter((child): child is DDObject => !!child);

      const resize = resizedBuildPlane(planeBefore, children, requested);
      const shiftNothing = resize.shift.x === 0 && resize.shift.y === 0;
      // A drag that ended where it started, or was stopped by the elements at
      // the size the plane already was, changes nothing worth a step.
      if (shiftNothing && resize.plane.width === planeBefore.width && resize.plane.height === planeBefore.height) {
        return;
      }

      // The elements as they were, in the same order as the moved copies, for undo.
      const movedChildrenBefore = resize.movedChildren.map((moved) => s.ddObjects[moved.id]);
      const after = [resize.plane, ...resize.movedChildren];
      const ddObjects = { ...s.ddObjects };
      // Put the new plane and each moved element in under its own id.
      for (const ddObject of after) ddObjects[ddObject.id] = ddObject;

      set({
        ddObjects,
        ...pushUndoEdit(s.undoStack, {
          kind: "replaceDDObjects",
          before: [planeBefore, ...movedChildrenBefore],
          after,
          cameraShift: resize.shift,
        }),
        // The elements' numbers moved by the shift; moving the view by the
        // same amount keeps them where they were on screen. Handed over in the
        // same write so the two appear together (see pendingCameraShift).
        ...(shiftNothing
          ? {}
          : { pendingCameraShift: withCameraShiftAdded(s.pendingCameraShift, resize.shift.x, resize.shift.y) }),
      });
    },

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
        // children, so it is undeletable (the build's ⋮ menu leaves Delete out too).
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
      const { designDescription, ddObjects, rootId, activeColorIds } = get();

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

      return { description: designDescription, ddObjects, rootId, dominoColors, activeColorIds };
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
        // "all" becomes the inventory as it is now, so colors added to it
        // later are not active in this build (see ActiveColorIds).
        activeColorIds: resolveActiveColorIds(design.activeColorIds, current.inventoryEntries),
      });

      // The new build plane may be a different size, so show all of it.
      // Optional-chained for the same reason enterDominoColoring's is: the
      // camera bridge only exists once the canvas has mounted.
      get().cameraApi?.resetZoom();
    },

    addElementsToBuild: (incoming, topLevelIds) => {
      const s = get();
      const merged = mergeElements(
        { ddObjects: s.ddObjects, rootId: s.rootId, nextDDObjectNumber: s.nextDDObjectNumber },
        incoming,
        topLevelIds,
      );

      // The colors go into color memory first, under the new ids, as in
      // loadBuildModel: each new element's modeller then restores them when it
      // first builds its dominoes. The ids are new to this session — the
      // counter only ever goes up — so nothing is already stored under them.
      const colorMemory = useDominoColorMemoryStore.getState();
      for (const ddObject of merged.addedDDObjects) {
        const colorByCell = merged.dominoColors[ddObject.id];
        if (colorByCell) colorMemory.put(ddObject.id, { colorByCell: new Map(colorByCell), lastDDObject: ddObject });
      }

      // The colors the new elements are painted with become active, so the
      // swatch panel offers what they were painted with. Not undone with the
      // add: an extra active color is harmless.
      const activeColorIds = [...new Set([...s.activeColorIds, ...colorIdsUsedIn(merged.dominoColors)])].sort(
        (first, second) => first - second,
      );

      set({
        ddObjects: merged.ddObjects,
        nextDDObjectNumber: merged.nextDDObjectNumber,
        activeColorIds,
        selectedDDObjectId: null,
        ...pushUndoEdit(s.undoStack, {
          kind: "addElements",
          rootBefore: merged.rootBefore,
          rootAfter: merged.rootAfter,
          addedDDObjects: merged.addedDDObjects,
        }),
      });

      // The build plane may have grown, so show all of it.
      get().cameraApi?.resetZoom();
    },
  };
};
