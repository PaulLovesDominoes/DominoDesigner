import { create } from "zustand";

import type { CameraApi, CameraShift, ScreenId, ToolId } from "./types";
import { DEFAULT_FORM_FACTOR_ID, type FormFactorId } from "./form-factors/registry";
import {
  dominoesLieOnBuildPlane,
  getDDObjectBounds,
  isDominoColorable,
  type DDObject,
  type DDObjectType,
} from "./build-designer/object-types/registry";
import type { CreationDrag, DDObjectId } from "./build-designer/object-types/base";
import { useDominoSelectionStore } from "./build-designer/dominoes/selectionStore";
import {
  createBuildModelSlice,
  type BuildModelSlice,
} from "./build-designer/build-model/appStoreSlice";
import {
  createDominoColorSlice,
  type DominoColorSlice,
} from "./build-designer/dominoes/appStoreSlice";
import {
  createInventorySlice,
  type InventorySlice,
} from "./domino-inventory/appStoreSlice";
import {
  createHistorySlice,
  undoEditReferencesId,
  pushUndoEdit,
  type HistorySlice,
  type UndoEdit,
} from "./build-designer/history/appStoreSlice";
import {
  createShapeSelectSlice,
  type ShapeSelectSlice,
} from "./build-designer/domino-coloring/shape-select/appStoreSlice";
import {
  createPaintBrushSlice,
  type PaintBrushSlice,
} from "./build-designer/domino-coloring/paint-brush/appStoreSlice";
import {
  createImageMapSlice,
  type ImageMapSlice,
} from "./build-designer/domino-coloring/image-map/appStoreSlice";
import {
  createBuildPlanSlice,
  type BuildPlanSlice,
} from "./build-designer/build-plan/appStoreSlice";
import { applyRemoveDDObject, ddObjectsEqual } from "./build-designer/object-types/ddObjectOps";
import { createStorageSlice, type StorageSlice } from "./storage/appStoreSlice";
import { createSettingsSlice, type SettingsSlice } from "./settings/appStoreSlice";

/**
 * Whether `id` is referenced by any UndoEdit still on the undo or redo
 * stack — i.e., whether some future undo/redo could still bring a deleted
 * DDObject back (a "delete" op whose subtree includes it), independent of
 * whether `id` is currently present in `ddObjects`. Used by
 * dominoes/store.ts and dominoes/colorMemory.ts to defer pruning a deleted
 * DDObject's domino data/color memory until it's truly unreachable, rather
 * than the instant it leaves `ddObjects` — otherwise undoing a delete would
 * reinsert the DDObject but its dominoes would already have been garbage
 * collected, coming back all default-grey with no memory of their colors.
 *
 * Lives here rather than alongside the rest of history because it is a query
 * against the *live store*, and keeping the one `useStore`-touching part of
 * history in store.ts is what leaves history/appStoreSlice.ts with no value
 * import from this module. The per-UndoEdit predicate it runs is history's,
 * and is imported.
 */
export function isDDObjectInUndoHistory(id: DDObjectId): boolean {
  const { undoStack, redoStack } = useStore.getState();
  return (
    undoStack.some((op) => undoEditReferencesId(op, id)) ||
    redoStack.some((op) => undoEditReferencesId(op, id))
  );
}

/**
 * The app store's state. Exported because slice modules type their own
 * StateCreator against it — see domino-inventory/appStoreSlice.ts, which holds
 * the inventory members that used to sit at the bottom of this interface.
 *
 * **Document state and view state.** The design itself — its description and
 * element hierarchy — is the build-model slice
 * (build-designer/build-model/appStoreSlice.ts), plus the domino colors in
 * dominoes/colorMemory.ts. Everything else here is view state: how the design
 * is being looked at. View state may refer to the design by element id, never
 * the reverse, and loading a design resets all of it except the short list
 * that slice's KEPT_ACROSS_DESIGN_LOAD names.
 */
export interface AppState
  extends BuildModelSlice,
    InventorySlice,
    HistorySlice,
    DominoColorSlice,
    ShapeSelectSlice,
    PaintBrushSlice,
    ImageMapSlice,
    BuildPlanSlice,
    StorageSlice,
    SettingsSlice {
  // Which screen is showing.
  screen: ScreenId;
  setScreen: (screen: ScreenId) => void;

  // Hamburger menu open/closed.
  menuOpen: boolean;
  toggleMenu: () => void;
  closeMenu: () => void;

  // Help panel open/closed.
  helpOpen: boolean;
  toggleHelp: () => void;
  closeHelp: () => void;
  // Pins the next help-panel open to a specific topic id instead of the
  // screen's default (see help/registry.ts's topicForScreen). Cleared whenever
  // the panel closes, so a later generic help-open isn't left pinned.
  helpTopicOverride: string | null;
  openHelpTopic: (id: string) => void;

  // Currently selected designer tool (single-select). "colorDominoes" has no
  // toolbar entry — see enterDominoColoring.
  activeTool: ToolId;
  /**
   * Switch tools. It deliberately cannot arm "newElement": that tool means
   * nothing without an element type alongside it, so startNewElement below is
   * its only way in, and excluding it here is what keeps "placing, but with
   * nothing to place" from being representable at all. ("colorDominoes" is
   * likewise only entered through enterDominoColoring, which sets activeTool
   * itself rather than going through this.)
   */
  setTool: (tool: Exclude<ToolId, "newElement">) => void;

  /**
   * Which DDObject type the "newElement" tool is about to place, and null
   * whenever any other tool is active — an invariant every write below
   * maintains, so a reader can treat a non-null value as live.
   *
   * This is what used to be said by a per-type ToolId ("field"). Holding it
   * here instead means registering a placeable type adds no ToolId member and
   * no per-type comparison anywhere; see build-designer/toolbar/toolConfig.ts's
   * PLACEMENT_TOOLS.
   */
  newElementType: DDObjectType | null;
  /** Arm placement of `type` — the only way into the "newElement" tool. */
  startNewElement: (type: DDObjectType) => void;

  /**
   * The form factor last chosen for a new element, which the next one starts
   * with — so a run of wooden fields doesn't mean choosing Lion every time. View
   * state, not part of any element. CreateByRegionTool passes it through
   * domino-inventory/object-model.ts's startingFormFactor, which swaps it for
   * one the inventory has colors in if it has none left.
   */
  newElementFormFactor: FormFactorId;
  setNewElementFormFactor: (formFactor: FormFactorId) => void;

  // The DDObject the user has selected for direct manipulation on the canvas /
  // in the hierarchy (null = nothing selected). Distinct from `activeTool`,
  // which is the drawing tool. The root BuildPlane is never selectable.
  selectedDDObjectId: DDObjectId | null;
  selectDDObject: (id: DDObjectId | null) => void;

  // Which DDObject's dominoes are being edited on the canvas (null = not in
  // domino coloring mode). The mode is fully modal — activeTool becomes
  // "colorDominoes", which is enough on its own to disarm SelectionTool,
  // CreateByRegionTool and BuildDesignerCanvas's onPointerMissed (none of them match
  // "select" or "newElement" anymore); Toolbar/Sidebar disable
  // the rest of the UI by reading activeTool directly. The two actions below are
  // the only ways out, wired to ModeHintBar's Done and Cancel respectively.
  dominoColoringId: DDObjectId | null;
  enterDominoColoring: (id: DDObjectId) => void;
  /** Keep the edits made in the mode; just leave. */
  exitDominoColoring: () => void;
  /**
   * Discard everything done inside the mode — rolling the undo stack back to
   * the state at entry — and leave. The confirmation prompt is ModeHintBar's
   * (it also decides whether there is anything to discard at all).
   */
  cancelDominoColoring: () => void;

  /**
   * Resize Field, a sub-mode of domino coloring: null when it is off. While it
   * is on, the element being colored shows resize handles
   * (domino-coloring/FieldResizeTool.tsx) and nothing else in the mode works —
   * no painting, selecting, image tools, swatches or clipboard — though undo
   * and redo do. ModeHintBar hides the mode's Done and Cancel while it is on;
   * Escape, a click outside the element, or the toolbar button ends it.
   *
   * `undoBarrier` is the entry on top of the undo stack when resizing started,
   * playing the part dominoColoringUndoBarrier plays for the mode as a whole:
   * undo stops there (history/appStoreSlice.ts's activeUndoBarrier), so undo
   * inside Resize Field only ever takes back a resize the user can see.
   */
  fieldResizeSession: { undoBarrier: UndoEdit | null } | null;
  /** Turns Resize Field on for the element being colored. */
  startFieldResize: () => void;
  /** Ends Resize Field, keeping the new size, which stays undoable. */
  finishFieldResize: () => void;

  // enterDominoColoring/exitDominoColoring also maintain the undo clamp
  // (`dominoColoringUndoBarrier`, declared in history/appStoreSlice.ts alongside
  // the undo() that enforces it); cancelDominoColoring drains back to it.

  // The selected swatch, the shortcut buffer and the four colour writes come
  // from DominoColorSlice (dominoes/appStoreSlice.ts).

  // The DDObject hierarchy (ddObjects/rootId/nextDDObjectNumber) and its
  // actions (createElement/updateDDObject/removeDDObject) come from
  // BuildModelSlice (build-designer/build-model/appStoreSlice.ts).

  // undoStack/redoStack/undo/redo/recordTransform come from HistorySlice.

  // DDObject whose properties dialog is open (null = closed); one at a time.
  editingDDObjectId: DDObjectId | null;
  // Set when the open dialog is a *creation* rather than an edit. Cancelling a
  // creation deletes the DDObject outright; cancelling an edit rolls it back.
  creatingDDObjectId: DDObjectId | null;
  // The drag that made the element being created, for as long as its creation
  // dialog is open (null otherwise). An editor that refits the element to a
  // different choice — a field changing form factor — fits to what was drawn,
  // read from these two points in its own terms, not to the element as it now
  // stands, which has already been fitted to the first choice.
  creationDrag: CreationDrag | null;
  // Values as of the moment the dialog opened. Edits are written straight into
  // `ddObjects` so the canvas previews them live, so this is the only record of
  // what to put back if the user cancels.
  editingSnapshot: DDObject | null;
  openProperties: (id: DDObjectId) => void;
  /** Keep the edited values; just close. */
  saveProperties: () => void;
  /** Put the snapshot back — reverting the canvas too — then close. */
  cancelProperties: () => void;

  // Imperative camera bridge, registered by CameraRig inside the <Canvas>.
  cameraApi: CameraApi | null;
  setCameraApi: (cameraApi: CameraApi | null) => void;
  /**
   * How far the view still has to be moved to keep up with a change just made
   * to the build, or null when it has kept up. Set by a step that moves every
   * element in the build's own coordinates while leaving them where they were
   * on the plane (resizing the plane from its west or south side, and the undo
   * and redo of that), in the same write as the elements themselves.
   *
   * Not a camera bridge call, because the timing is the point. The canvas only
   * sees the moved elements once React has re-rendered it, and a frame can be
   * drawn before then; panning straight away showed one frame of the old plane
   * through the moved camera, a visible jump. CameraRig instead applies this in
   * a layout effect — code React runs as part of the same update that puts the
   * moved elements into the scene, before anything can be drawn — and clears it.
   */
  pendingCameraShift: CameraShift | null;
  clearPendingCameraShift: () => void;

  /**
   * The size, in mm, the build plane would be if the handle being dragged were
   * let go now, for ModeHintBar to show; null when no plane handle is being
   * dragged. Set by SelectionTool on every pointer move of the drag. Nothing is
   * written to the plane itself until the drag ends (resizeBuildPlane).
   */
  buildPlaneDragSize: { width: number; height: number } | null;
  setBuildPlaneDragSize: (size: { width: number; height: number } | null) => void;

  /**
   * The selected element's rotation in degrees while its rotate handle is
   * being dragged, for ModeHintBar to show; null when no such drag is under
   * way. Set by SelectionTool on every pointer move of the drag.
   */
  rotateDragDegrees: number | null;
  setRotateDragDegrees: (degrees: number | null) => void;
}

export const useStore = create<AppState>()((set, get, api) => ({
  // The app opens on the Home page; the Build Designer is entered from there,
  // by opening a build (build-model/storage/openBuild.ts).
  screen: "home",
  setScreen: (screen) => set({ screen }),

  menuOpen: false,
  toggleMenu: () => set((s) => ({ menuOpen: !s.menuOpen })),
  closeMenu: () => set({ menuOpen: false }),

  helpOpen: false,
  toggleHelp: () =>
    set((s) => {
      const helpOpen = !s.helpOpen;
      return { helpOpen, ...(helpOpen ? {} : { helpTopicOverride: null }) };
    }),
  closeHelp: () => set({ helpOpen: false, helpTopicOverride: null }),
  helpTopicOverride: null,
  openHelpTopic: (id) => set({ helpOpen: true, helpTopicOverride: id }),

  activeTool: "select",
  setTool: (activeTool) => set({ activeTool, newElementType: null }),

  newElementType: null,
  startNewElement: (newElementType) => set({ activeTool: "newElement", newElementType }),

  newElementFormFactor: DEFAULT_FORM_FACTOR_ID,
  setNewElementFormFactor: (newElementFormFactor) => set({ newElementFormFactor }),

  selectedDDObjectId: null,
  selectDDObject: (selectedDDObjectId) => set({ selectedDDObjectId }),

  dominoColoringId: null,
  // dominoColoringUndoBarrier's initial value comes from HistorySlice; the two
  // actions below are its only writers.
  enterDominoColoring: (id) => {
    const s = get();
    const ddObject = s.ddObjects[id];
    if (!ddObject || !isDominoColorable(ddObject)) return;
    // Everything Cancel has to put back, captured before anything can change it.
    s.captureDominoColorSnapshot(id);
    set({
      dominoColoringId: id,
      selectedDDObjectId: id,
      activeTool: "colorDominoes" as ToolId,
      // Reachable while placement is armed — the sidebar row's double-click
      // works whatever tool is active — so this keeps newElementType's "null
      // unless the tool is newElement" invariant.
      newElementType: null,
      // Undefined on an empty stack, normalised to null = no clamp needed.
      dominoColoringUndoBarrier: s.undoStack[s.undoStack.length - 1] ?? null,
      // Closes the mode's history: undo is clamped at the barrier, but redo
      // deliberately isn't, so a leftover pre-mode redoStack would let Ctrl+Y
      // replay pre-mode work *into* the mode — which cancelDominoColoring would
      // then discard from the stack without reverting. Dropping it here also
      // costs nothing, since the first in-mode edit's pushUndoEdit clears the
      // redo stack anyway; this only brings that forward.
      redoStack: [],
    });
    // Fit the element's dominoes to the canvas, looking straight at the surface
    // they lie on: a mode whose whole purpose is per-domino work is unusable at
    // build-plane zoom. Imperative, so it sits outside the set() rather than in
    // an updater. Optional-chained because CameraRig registers the api from
    // inside the <Canvas> — a call before that mounts is a harmless no-op. The
    // view is remembered first, so that leaving can put it back if framing had
    // to turn the camera (coloring is always done looking straight at the
    // dominoes, which for a heck wall means facing it).
    s.cameraApi?.rememberView();
    s.cameraApi?.frameColoringPlane(id);
  },
  exitDominoColoring: () => {
    // Before the set, because it has to see dominoColoringId still set: a mapping
    // run left going would keep recolouring a field nobody is editing, and would
    // then push its undo entry after the mode's barrier had already been
    // cleared. Cancelling puts back whatever it had painted so far.
    get().cancelColorMapping();
    set((s) => {
      if (s.dominoColoringId) {
        useDominoSelectionStore.getState().clear(s.dominoColoringId);
        // The brush hover has to be cleared here explicitly, and cannot be left
        // to DominoColoringTool's resetBrushView effect: this update nulls
        // dominoBrushId and dominoColoringId together, so by the time that effect
        // runs it has no id to clear under and the hover would be stranded —
        // white boxes left over a field nobody is editing any more.
        useDominoSelectionStore.getState().clearBrushHover(s.dominoColoringId);
      }
      // Note the color clipboard is deliberately NOT cleared alongside the
      // selected swatch and shortcut buffer below: it holds a snapshot of its
      // source element, so it stays valid after leaving the mode and lets a
      // pattern copied in one field be pasted into another. Only the handlers
      // unregister (that's DominoColoringTool's doing), not the buffer.
      return {
        // Every image UndoEdit is dropped from the history, and they are gone
        // for good.
        //
        // A picture is only ever on screen inside this mode, so an image
        // UndoEdit surviving past it could only ever be undone invisibly —
        // Ctrl+Z would appear to do nothing at all. That is the rule these
        // UndoEdits are held to (see the "imageMap" cases in
        // history/appStoreSlice.ts, which enforce the same thing from the other
        // side), and outside the mode it cannot be met.
        //
        // Pulling entries out of the middle of the stacks is safe because an
        // image UndoEdit touches nothing but `imageMaps`, which no other kind
        // reads — so what is left still replays in order. It is also what lets
        // assetStore.ts's pruner free the megabytes held by every picture
        // deleted or replaced during the session: that memory is kept alive
        // *by* these entries, and only by them.
        //
        // dominoColoringUndoBarrier cannot be one of the entries removed here: it
        // is captured on entry, and this purge means no image UndoEdit is ever
        // on the stack at that moment. It is cleared below in any case.
        undoStack: s.undoStack.filter((op) => op.kind !== "imageMap"),
        redoStack: s.redoStack.filter((op) => op.kind !== "imageMap"),
        dominoColoringId: null,
        selectedDDObjectId: s.dominoColoringId,
        activeTool: "select" as ToolId,
        dominoColoringUndoBarrier: null,
        // The one place the selected swatch is cleared. Nothing inside the mode
        // does — not Escape, not picking up a brush — so a colour chosen once
        // lasts the whole session.
        dominoSelectedSwatchId: null,
        dominoColorShortcut: "",
        // A keyboard pick's pressed-button flash normally un-presses itself on a
        // timer, but DominoColoringTool's keydown effect clears that timer when it
        // tears down — which is exactly now. Leaving the mode inside the flash
        // window would otherwise strand a swatch looking held down for good.
        dominoPressedSwatchId: null,
        dominoColoringSnapshot: null,
        // The Expand toggle is a view aid scoped to the mode, so leaving it
        // restores the dominoes' real size — no separate teardown needed.
        dominoExpanded: false,
        // Same reasoning for the armed shape-select gesture: it only means
        // anything inside the mode, so leaving returns the next visit to the
        // default rectangle rubber band.
        dominoShapeSelectId: null,
        dominoShapeSelectHint: null,
        // And for an armed paint brush. Its *size* deliberately survives, in
        // dominoBrushSizes — that is a preference the user set once, not
        // per-session state. dominoStroke should already be null (a stroke ends
        // on pointerup, and Done is a button click), but clearing it here means
        // no half-finished stroke can outlive the mode it belongs to.
        dominoBrushId: null,
        dominoStroke: null,
        // And for the two image sub-modes. The picture itself deliberately
        // survives, in imageMaps — Done keeps it, so re-entering the mode shows
        // it exactly where it was left. Only Cancel throws it away (see below).
        imageMapActive: false,
        imageTransformActive: false,
        imageMapMessage: null,
        imageMapEntryWarning: "none" as const,
        // Resize Field only exists inside the mode. (ModeHintBar hides Done and
        // Cancel while it is on, so this is for a load or a deleted element.)
        fieldResizeSession: null,
      };
    });
    // Back to a view the user had turned before coming in. Imperative, so
    // outside the set(), like the framing in enterDominoColoring.
    get().cameraApi?.restoreViewIfTurned();
  },

  fieldResizeSession: null,
  startFieldResize: () => {
    const s = get();
    const id = s.dominoColoringId;
    if (!id || s.fieldResizeSession) return;
    const ddObject = s.ddObjects[id];
    // Handles go round the element's footprint, so a type with none can't be
    // resized, and neither can one whose dominoes stand off the build plane
    // (see dominoesLieOnBuildPlane).
    if (!ddObject || !getDDObjectBounds(ddObject) || !dominoesLieOnBuildPlane(ddObject)) return;

    // A mapping run left going would go on writing into dominoes a resize is
    // about to renumber.
    s.cancelColorMapping();
    // Which dominoes are selected, and which the brush is over, are kept as
    // positions in the field's list of dominoes, which a resize renumbers. Left
    // in place they would come out of resizing naming different dominoes.
    useDominoSelectionStore.getState().clear(id);
    useDominoSelectionStore.getState().clearBrushHover(id);

    set({
      fieldResizeSession: {
        // Undefined on an empty stack, normalised to null = nothing to stop at.
        undoBarrier: s.undoStack[s.undoStack.length - 1] ?? null,
      },
      // Redo would otherwise replay coloring work undone before resizing began,
      // which is not something this sub-mode allows — and colors replayed by
      // domino position onto a field resizing has renumbered would land on the
      // wrong dominoes.
      redoStack: [],
      // Everything else in the mode that owns canvas drags or the sidebar is
      // switched off, so that the handles are the only thing to act on. The
      // picture itself stays as it is, shown or hidden.
      dominoShapeSelectId: null,
      dominoShapeSelectHint: null,
      dominoBrushId: null,
      imageMapActive: false,
      imageTransformActive: false,
      imageMapMessage: null,
      dominoColorShortcut: "",
    });
  },
  finishFieldResize: () => set({ fieldResizeSession: null }),

  cancelDominoColoring: () => {
    // Put the colours, and the element's size if Resize Field changed it, back
    // from the entry snapshot rather than replaying the
    // undo stack backwards. Replaying cannot be exact: HISTORY_LIMIT drops
    // entries off the front, so past that many in-mode edits the earliest ones
    // no longer exist to be undone and the field comes back partly painted.
    // See the snapshot's declaration in dominoes/appStoreSlice.ts.
    get().restoreDominoColorSnapshot();

    const s = get();
    // The picture goes too, along with the set of dominoes it was allowed to
    // fill. Cancel means "put this element back the way it was when I started",
    // and a picture the user placed during the session is part of what they are
    // taking back — unlike Done, which keeps it so re-entering finds it where it
    // was left.
    if (s.dominoColoringId) s.discardImageMapSession(s.dominoColoringId);

    // Drop the in-mode entries from the history: they describe changes that no
    // longer happened. Everything after the barrier is in-mode work — and
    // lastIndexOf returns -1 exactly when the barrier has aged off the front,
    // in which case every surviving entry is in-mode work and the whole stack
    // goes, which is the same reasoning that makes the undo clamp lapse safely.
    //
    // Throwing the entries away rather than inverting them is sound because
    // everything they could describe has already been put back by hand: the
    // colours and the element's size by restoreDominoColorSnapshot above, and the
    // picture by discardImageMapSession. Those are the only things the mode can
    // change, which is what enterDominoColoring's redoStack reset secures —
    // without it a Ctrl+Y could have replayed pre-mode work into the mode, and
    // that *would* be dropped here without being undone.
    const keep = s.dominoColoringUndoBarrier
      ? s.undoStack.lastIndexOf(s.dominoColoringUndoBarrier) + 1
      : 0;
    set({
      undoStack: s.undoStack.slice(0, keep),
      // Nothing in here survived the cancel either — it can only hold in-mode
      // UndoEdits, again per enterDominoColoring's reset.
      redoStack: [],
    });
    get().exitDominoColoring();
  },

  editingDDObjectId: null,
  editingSnapshot: null,
  creatingDDObjectId: null,
  creationDrag: null,
  openProperties: (id) =>
    set((s) => ({ editingDDObjectId: id, editingSnapshot: s.ddObjects[id] ?? null })),
  saveProperties: () =>
    set((s) => {
      const base = {
        editingDDObjectId: null,
        editingSnapshot: null,
        creatingDDObjectId: null,
        creationDrag: null,
        // Finishing a creation ends the tool's placement mode. A plain edit
        // leaves whatever tool is active alone.
        ...(s.creatingDDObjectId
          ? { activeTool: "select" as ToolId, newElementType: null }
          : {}),
      };

      // A creation's "before" state is "didn't exist" — always record, and
      // record the whole final object rather than each edit made while the
      // dialog was open (Cancel would have discarded them all anyway).
      if (s.creatingDDObjectId) {
        const ddObject = s.ddObjects[s.creatingDDObjectId];
        if (!ddObject) return base;
        return {
          ...base,
          ...pushUndoEdit(s.undoStack, { kind: "create", ddObject, parentId: s.rootId }),
        };
      }

      // A plain edit: diff the pre-dialog snapshot against the live object.
      // Equal means nothing actually changed — Save-with-no-edits records nothing.
      if (s.editingDDObjectId && s.editingSnapshot) {
        const live = s.ddObjects[s.editingDDObjectId];
        if (live && !ddObjectsEqual(s.editingSnapshot, live)) {
          return {
            ...base,
            ...pushUndoEdit(s.undoStack, {
              kind: "properties",
              before: s.editingSnapshot,
              after: live,
            }),
          };
        }
      }

      return base;
    }),
  cancelProperties: () => {
    const creatingId = get().creatingDDObjectId;

    // Cancelling a creation discards the DDObject outright — it was never
    // saved, so no `create` was ever pushed either. This must go through the
    // raw removal helper, not the public removeDDObject, or it would push a
    // dangling `delete` with nothing to pair against — Undo would then
    // resurrect an object the user explicitly discarded.
    if (creatingId) {
      set((s) => {
        const result = applyRemoveDDObject(
          s.ddObjects,
          s.rootId,
          s.editingDDObjectId,
          s.selectedDDObjectId,
          s.dominoColoringId,
          creatingId,
        );
        return {
          ...(result?.patch ?? {}),
          creatingDDObjectId: null,
          creationDrag: null,
          activeTool: "select" as ToolId,
          newElementType: null,
        };
      });
      return;
    }

    set((s) => {
      const snapshot = s.editingSnapshot;
      if (!snapshot) return { editingDDObjectId: null, editingSnapshot: null };

      const live = s.ddObjects[snapshot.id];
      // The DDObject may have been deleted, or gained/lost children, while the
      // dialog was open. Roll back the edited properties only — never the
      // hierarchy.
      const restored =
        live && "children" in live && "children" in snapshot
          ? { ...snapshot, children: live.children }
          : snapshot;

      return {
        ddObjects: live
          ? { ...s.ddObjects, [snapshot.id]: restored as DDObject }
          : s.ddObjects,
        editingDDObjectId: null,
        editingSnapshot: null,
      };
    });
  },

  cameraApi: null,
  setCameraApi: (cameraApi) => set({ cameraApi }),
  pendingCameraShift: null,
  clearPendingCameraShift: () => set({ pendingCameraShift: null }),

  buildPlaneDragSize: null,
  setBuildPlaneDragSize: (buildPlaneDragSize) => set({ buildPlaneDragSize }),

  rotateDragDegrees: null,
  setRotateDragDegrees: (rotateDragDegrees) => set({ rotateDragDegrees }),

  // Slices are spread in alongside the members still declared inline above.
  // They receive the same (set, get, api) triple create() hands this
  // initializer, so a slice's `set`/`get` see the whole AppState, not just
  // their own members.
  ...createBuildModelSlice(set, get, api),
  ...createInventorySlice(set, get, api),
  ...createHistorySlice(set, get, api),
  ...createDominoColorSlice(set, get, api),
  ...createShapeSelectSlice(set, get, api),
  ...createPaintBrushSlice(set, get, api),
  ...createImageMapSlice(set, get, api),
  ...createBuildPlanSlice(set, get, api),
  ...createStorageSlice(set, get, api),
  ...createSettingsSlice(set, get, api),
}));