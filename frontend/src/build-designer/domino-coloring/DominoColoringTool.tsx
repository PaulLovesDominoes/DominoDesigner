import { useEffect, useMemo, useRef, useState } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { EdgesGeometry, PlaneGeometry, type Object3D, type Scene, type Raycaster } from "three";

import { useStore } from "../../store";
import { isAddModifier } from "../../utils/platform";
import {
  getArrowKeysFollowAxes,
  getColoringPlane,
  getDominoFormFactor,
  getSnapShapePoint,
} from "../object-types/registry";
import { colorableInventoryEntries } from "../../domino-inventory/object-model";
import type { DDObjectId, DominoSurface } from "../object-types/base";
import type { Bounds } from "../../types";
import { useDominoDataStore } from "../dominoes/store";
import { surfaceTransform, worldToSurface } from "../dominoes/surfaceTransform";
import { resolveDrawnDominoFaces } from "../dominoes/expansion";
import type { DominoHalfExtents } from "../dominoes/footprint";
import {
  dominoFaces,
  newFaceHalfExtents,
  readFaceHalfExtents,
  type DominoFaces,
} from "../dominoes/faces";
import {
  HIDE_SWATCH_ID,
  UNASSIGNED_SWATCH_ID,
  type DominoSwatchId,
} from "../dominoes/swatches";
import {
  indicesWithCentersBetween,
  nearestInDirection,
  type Direction,
} from "../dominoes/object-model";
import { footprintBounds, footprintTouchesRect } from "../../utils/orientedRect";
import {
  useDominoSelectionStore,
  type DominoSelectionEntry,
} from "../dominoes/selectionStore";
import { makeDominoColorClipboardHandlers } from "../dominoes/clipboardHandlers";
import { useCutCopyHandler, usePasteHandler } from "../../clipboard/useClipboardHandlers";
import { getShapeSelect } from "./shape-select/registry";
import { indicesInShape, selectionFrom } from "./shape-select/dispatcher";
import {
  NO_SNAP,
  type SelectionGestureMode,
  type ShapeGestureSequence,
  type ShapeSelectEvent,
  type SnapShapePoint,
} from "./shape-select/base";
import {
  PREVIEW_BORDER_ORDER,
  PREVIEW_BORDER_Z,
  PREVIEW_FILL_Z,
  PREVIEW_ORDER,
  previewStyleFor,
} from "./shape-select/preview";
import { getDominoBrush } from "./paint-brush/registry";
import { indicesUnderBrush } from "./paint-brush/coverage";

// Z layering, lowest first — same convention as SelectionTool.tsx. Every height
// here is off the element's domino surface rather than the build plane, since
// everything this tool draws sits inside a group carrying the surface's place
// and turn (see the render below). The catch plane sits just in front of the
// surface. The drag preview's own layer lives in shape-select/preview.ts, since
// the rectangle band below and every shape variant have to agree on it.
const CATCH_Z = 0.5;
const OUTLINE_Z = 1;

// The frame drawn round the DDObject whose dominoes are being edited. Original white,
// then changed to grey (to not conflict with the region selection color), but now
// changed back to white because "grey" basically disappeared.
//
// Deliberately it should not be any other color (other than white, black or gray)
// so as to stay as neutral as possible
// in terms of the user's artistic intentions for the colors they are creating in the 
// domoino element.
//
const MODE_OUTLINE_COLOR = "#FFFFFF";

// The catch plane's size — far past the build plane, always, so a selection
// gesture can be *started* anywhere as well as dragged anywhere. Ending
// off-plane matters because a drag that loses pointermove/pointerup is stranded
// half-finished; starting off-plane matters most for shape select, where the
// center of a large circle whose arc just clips the field naturally falls well
// outside it. Same size as SelectionTool.tsx's mid-drag catch plane.
//
// Two consequences, both intended. A click far off the build plane now clears
// the selection, exactly as an empty click on it does — previously such a click
// fell through to BuildDesignerCanvas's onPointerMissed, which only acts for the
// Select tool and so did nothing at all inside this mode. And onPointerMissed is
// now unreachable while the mode is on, which for the same reason changes
// nothing.
//
// Safe only because this plane exists solely inside domino coloring mode
// (see the early return below), where SelectionTool and CreateByRegionTool are
// both disarmed by the activeTool === "colorDominoes" check. OrbitControls is
// unaffected either way: it listens on gl.domElement at the DOM level, so an R3F
// mesh handler's stopPropagation never reaches it.
const CATCH_SIZE = 1_000_000;

// Clear space (mm) between the mode outline and the outermost dominoes it
// surrounds. Measured from the dominoes rather than the element's own bounds so
// the gap stays constant: a normalised field's boundary rectangle sits exactly
// on the outer domino edges (requiredSpan is precisely the dominoes' drawn
// span), which left the outline flush against them, while a handle-dragged one
// can sit up to a full pitch outside them.
const MODE_OUTLINE_MARGIN = 10;

// Movement past this (mm) turns a press into a rubber-band drag rather than a
// click. Small relative to a domino's pitch (tens of mm), so it doesn't feel
// like a dead zone.
const DRAG_THRESHOLD_MM = 2;

/**
 * How long a swatch stays drawn as pressed after being picked from the keyboard.
 * Long enough to register as a flash, short enough that holding a shortcut key
 * down doesn't leave a button looking stuck.
 */
const SWATCH_PRESS_FLASH_MS = 140;

interface Rect {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * The smallest axis-aligned rectangle holding a domino's face — the face itself
 * for a domino that hasn't been turned. Every hit test below measures against
 * the faces as drawn (dominoes/expansion.ts's resolveDrawnDominoFaces), so it
 * follows both the element's form factor and the Expand toggle: a domino drawn
 * oversized must be selectable at the size it is drawn, or the rubber band
 * visibly cuts through one without taking it. `scratch` is filled with the
 * face's half-extents, so a loop over every domino allocates nothing for them.
 */
function faceBounds(faces: DominoFaces, i: number, scratch: DominoHalfExtents): Rect {
  return footprintBounds(
    faces.centers[2 * i],
    faces.centers[2 * i + 1],
    faces.directions[2 * i],
    faces.directions[2 * i + 1],
    readFaceHalfExtents(faces, i, scratch),
  );
}

/**
 * Where the mode outline is drawn: MODE_OUTLINE_MARGIN outside every domino's
 * drawn face, in the surface's own coordinates (the ones DominoData positions
 * are in). Falls back to the whole surface for an element with no dominoes.
 *
 * Measured off the dominoes rather than the element's `bounds()`, which keeps
 * the outline type-agnostic and is safe in a way substituting this for a type's
 * `bounds()` would not be: the outline is decorative, and nothing measures a
 * drag against it. Each domino's own face goes in, since dominoes may be turned
 * and a turned one reaches out by a different amount on each axis.
 */
function modeOutlineRect(surface: DominoSurface, faces: DominoFaces | undefined): Bounds {
  if (!faces || faces.count === 0) {
    return {
      x: -MODE_OUTLINE_MARGIN,
      y: -MODE_OUTLINE_MARGIN,
      width: surface.width + 2 * MODE_OUTLINE_MARGIN,
      height: surface.height + 2 * MODE_OUTLINE_MARGIN,
    };
  }
  // The rectangle holding every domino's face.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const scratch = newFaceHalfExtents();
  for (let i = 0; i < faces.count; i++) {
    const f = faceBounds(faces, i, scratch);
    minX = Math.min(minX, f.minX);
    minY = Math.min(minY, f.minY);
    maxX = Math.max(maxX, f.maxX);
    maxY = Math.max(maxY, f.maxY);
  }
  return {
    x: minX - MODE_OUTLINE_MARGIN,
    y: minY - MODE_OUTLINE_MARGIN,
    width: maxX - minX + 2 * MODE_OUTLINE_MARGIN,
    height: maxY - minY + 2 * MODE_OUTLINE_MARGIN,
  };
}

/**
 * Intersection test: every domino whose face (as drawn, Expand included)
 * overlaps `rect` at all, however slightly. This is what a rubber-band drag
 * uses — a box the user can see cutting across a row is expected to take that
 * row.
 *
 * Deliberately not used for Shift+Arrow, whose box runs exactly to the edges
 * of the two corner dominoes (dominoes/object-model.ts's
 * indicesWithCentersBetween): an overlap test there would take the next row
 * out, on the far side of a tight pitch.
 */
function touchedIndices(faces: DominoFaces, rect: Rect): number[] {
  const result: number[] = [];
  const scratch = newFaceHalfExtents();
  for (let i = 0; i < faces.count; i++) {
    // The turned face itself, not the rectangle holding it, which would take a
    // turned domino whose empty corner the box merely clipped.
    const touches = footprintTouchesRect(
      faces.centers[2 * i],
      faces.centers[2 * i + 1],
      faces.directions[2 * i],
      faces.directions[2 * i + 1],
      readFaceHalfExtents(faces, i, scratch),
      rect,
    );
    if (touches) result.push(i);
  }
  return result;
}

/**
 * The inventory colours the shortcut keys may pick for the element being
 * coloured: active in the build, and in its form factor. Read from the store at
 * the moment of the keypress, like everything else in the keyboard handler. The
 * swatch panel offers the same set through dominoSwatches, so a key can never
 * pick a colour the panel does not show — an inactive colour, listed dimmed, is
 * not offered to the keys.
 */
function colorableEntriesNow() {
  const s = useStore.getState();
  const edited = s.dominoColoringId ? s.ddObjects[s.dominoColoringId] : undefined;
  return edited
    ? colorableInventoryEntries(s.inventoryEntries, getDominoFormFactor(edited), s.activeColorIds)
    : [];
}

/**
 * Whether two ascending index lists are identical. `touchedIndices` builds them
 * in order, so this is a plain elementwise compare — and it is what stops a
 * rubber-band drag from redrawing every domino at pointer-event rate when the
 * box moved but swept nothing new (the compare is integers only; the redraw it
 * skips rewrites a matrix, a colour and two attributes per domino).
 */
function sameIndices(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Shift+Arrow's live selection: everything preserved from before the
 * Shift+Arrow sequence began, unioned with the dominoes whose centers lie in
 * the box reaching the edges of the two selection corners — recomputed fresh on every
 * press, never accumulated, so the box can shrink back down as freely as it
 * grows.
 *
 * This is the only reader of either corner index in the app; every other site
 * that touches them only sets them for a Shift+Arrow that may follow.
 */
function recomputeFromRect(
  faces: DominoFaces,
  baseSelection: Set<number>,
  selectionFixedCornerIndex: number,
  selectionMovingCornerIndex: number,
): Set<number> {
  const selected = new Set(baseSelection);
  const between = indicesWithCentersBetween(
    faces,
    selectionFixedCornerIndex,
    selectionMovingCornerIndex,
  );
  for (const i of between) selected.add(i);
  return selected;
}

/**
 * Finds the field's domino InstancedMesh by its userData tag (set in
 * dominoes/modeller.tsx). A scene traversal rather than a ref registry — this
 * only runs on discrete pointer gestures (down/up), not per frame, so the cost
 * is negligible for a scene this size.
 */
function findDominoMesh(scene: Scene, dominoColoringId: DDObjectId): Object3D | undefined {
  let found: Object3D | undefined;
  scene.traverse((obj) => {
    if (!found && (obj.userData as { ddObjectId?: DDObjectId }).ddObjectId === dominoColoringId) {
      found = obj;
    }
  });
  return found;
}

/**
 * Raycasts directly against the field's domino InstancedMesh, bypassing R3F's
 * synthetic pointer-event system (e.intersections) entirely. That system only
 * considers objects that have their own pointer-event JSX props registered —
 * and the domino mesh deliberately has none, so DDObject-level pick planes
 * underneath it (SelectionTool's PickPlane) keep receiving clicks unblocked
 * (see dominoes/modeller.tsx and CLAUDE.md's Selection section). `raycaster`
 * is the same THREE.Raycaster R3F itself just used to resolve this pointer
 * event, already pointed along the current ray.
 */
function hitDominoIndex(
  scene: Scene,
  raycaster: Raycaster,
  dominoColoringId: DDObjectId,
): number | undefined {
  const mesh = findDominoMesh(scene, dominoColoringId);
  if (!mesh) return undefined;
  const hits = raycaster.intersectObject(mesh, false);
  return hits.length > 0 ? hits[0].instanceId : undefined;
}

/**
 * One in-progress selection gesture — "sequence" rather than "gesture" because
 * a shape-select variant may span several presses and releases before it calls
 * itself finished. The rectangle band always completes in one press-drag-release.
 */
interface GestureSequenceState {
  /** Where the first press landed, in the edited element's surface coordinates. */
  startOnSurface: { x: number; y: number };
  startIndex: number | undefined;
  /**
   * Whether this gesture replaces the selection, adds to it (Ctrl) or removes
   * from it (Alt). Read once, from the sequence's first press, and then fixed —
   * so pressing or releasing Alt part-way through a drag changes nothing, and a
   * shape spanning several presses means one thing from start to finish.
   *
   * Applies to region gestures only: the rectangle rubber band and every shape.
   * A plain click never removes — see the "remove" branch in onPointerUp.
   */
  selectionGestureMode: SelectionGestureMode;
  dragging: boolean;
  /**
   * The selection as it stood when the sequence began. A rubber-band drag now
   * previews live, replacing the stored selection on every frame, so Ctrl+drag's
   * union has to build on this snapshot rather than on the store — which after
   * the first frame holds this very drag's own preview. It is also what Escape
   * mid-drag puts back. Holding the reference is a sound snapshot because every
   * write path calls `replace` with a brand-new entry; nothing mutates one in
   * place.
   */
  before: DominoSelectionEntry | undefined;
  /** Index set last pushed, so a frame that swept nothing new skips the redraw. */
  lastIndices: number[] | undefined;
  /**
   * Set once the armed shape's variant has claimed this sequence, and null
   * while no shape is armed (the rectangle band's case) or the variant returned
   * "ignore" and the plain click branches still apply.
   */
  shape: ShapeGestureSequence | null;
}

const DIRECTION_KEYS: Record<string, Direction> = {
  ArrowRight: "+x",
  ArrowLeft: "-x",
  ArrowUp: "+y",
  ArrowDown: "-y",
};

/**
 * Domino coloring mode's canvas tool: entry is handled elsewhere (SelectionTool's
 * PickPlane double-click, DDObjectsPanel's row double-click); this owns
 * everything once inside the mode — the light-grey no-fill mode-outline,
 * per-domino click/Ctrl+click/drag/Ctrl+drag/Alt+drag selection, and arrow-key
 * navigation. Mounted unconditionally alongside
 * CreateByRegionTool/SelectionTool; self-arms via early return, like both of
 * those.
 *
 * Selection is not undoable and has no snapshot/rollback — this pass only
 * selects dominoes, it never edits them, so there's nothing to commit or
 * revert; the store write pattern deliberately mirrors that (every gesture
 * calls replace()/clear() directly, no staging).
 */
export default function DominoColoringTool() {
  const dominoColoringId = useStore((s) => s.dominoColoringId);
  // The mode outline is measured off the dominoes, so unlike everything else in
  // this file it has to follow DominoData itself — a resize regenerates the
  // buffers without necessarily re-rendering this component otherwise. These
  // three plus the expansion inputs below are what modeOutlineRect reads.
  const dataVersion = useDominoDataStore((s) =>
    dominoColoringId ? s.versions[dominoColoringId] : undefined,
  );
  const dominoExpanded = useStore((s) => s.dominoExpanded);
  const editedDDObject = useStore((s) =>
    s.dominoColoringId ? s.ddObjects[s.dominoColoringId] : undefined,
  );

  // The plane the edited element is colored on (the build plane for a field,
  // the face of a heck wall, the front of a fall wall), and the place and turn
  // of the <group> everything below is drawn inside. Worked out from the element
  // rather than in a store selector: getColoringPlane builds a fresh object with nested
  // objects inside it, which a selector would hand back as "changed" on every
  // store write, re-rendering forever (the React #185 trap). The element itself
  // is the store's own stable reference, and is the only thing the answer
  // depends on. undefined also covers a dangling dominoColoringId (the DDObject
  // no longer exists), same as SelectionTool's equivalent guard.
  //
  // Everything this tool keeps — the gesture's start, the rubber band's corner,
  // the brush's nib — is in the plane's own coordinates, the ones the dominoes'
  // faces are in (dominoes/faces.ts). A pointer's world point is turned into
  // them by worldToSurface the moment it arrives, in each handler, and nowhere
  // else. (The name `surface` is kept from when this was always the domino
  // surface, which it still is for every element but a fall wall.)
  const surface = useMemo(
    () => (editedDDObject ? getColoringPlane(editedDDObject) : undefined),
    [editedDDObject],
  );
  const surfacePlacement = useMemo(
    () => (surface ? surfaceTransform(surface) : undefined),
    [surface],
  );

  // Which shape-select gesture is armed, if any — null means the default
  // rectangle rubber band. A primitive, so no useShallow needed. The definition
  // is resolved outside the selector deliberately: a selector that calls an
  // accessor is one refactor away from the React #185 trap the two useShallow
  // subscriptions above exist for.
  const shapeSelectId = useStore((s) => s.dominoShapeSelectId);
  const shapeDefinition = shapeSelectId ? getShapeSelect(shapeSelectId) : undefined;

  // The three sub-modes, any of which takes the canvas away from this tool
  // entirely: while one is on, this draws only the mode outline and handles no
  // input at all. See the early return below.
  //
  // They take it for different reasons. Image mapping is a whole mode of its own
  // and switches every domino tool off. Resize and Move is smaller but needs the
  // presses: it is ImageTransformTool that must receive them, and only one of
  // the two can, since both cover the canvas at the same height. Resize Field
  // is both: it switches everything else off, and FieldResizeTool needs the
  // presses for its handles.
  const imageMapActive = useStore((s) => s.imageMapActive);
  const imageTransformActive = useStore((s) => s.imageTransformActive);
  const fieldResizing = useStore((s) => s.fieldResizeSession !== null);
  const subModeOwnsCanvas = imageMapActive || imageTransformActive || fieldResizing;

  // Which paint brush is armed, if any, and how big its nib currently is. Both
  // primitives, so no useShallow needed, and the definition is resolved outside
  // the selector for the same reason the shape's is. A brush and a shape can
  // never both be armed — each store setter clears the other.
  const brushId = useStore((s) => s.dominoBrushId);
  const brushDefinition = brushId ? getDominoBrush(brushId) : undefined;
  // How big the nib is comes off the brush's own definition, not a shared table:
  // "Medium" is a different reach for the pencil than for the quill (see
  // DOMINO_BRUSH_SIZES). Only the chosen size *id* is subscribed to; the
  // millimetres are looked up outside the selector, since a selector that calls
  // a registry accessor is one refactor from the React #185 trap the two
  // useShallow subscriptions above exist for.
  const brushSizeId = useStore((s) =>
    s.dominoBrushId ? s.dominoBrushSizes[s.dominoBrushId] : null,
  );
  const brushSizeMm = brushDefinition && brushSizeId ? brushDefinition.sizeMm[brushSizeId] : 0;
  // A brush paints the selected swatch, so with nothing selected there is
  // nothing for it to do — it draws no nib at all rather than hovering
  // uselessly.
  const dominoSelectedSwatchId = useStore((s) => s.dominoSelectedSwatchId);

  // How the edited DDObject's type snaps a point onto its own grid, falling back
  // to NO_SNAP for a type that declares none — so a shape variant can call it
  // unconditionally. Memoized rather than built per event: a pointermove would
  // otherwise allocate a closure per frame. editedDDObject is already subscribed
  // above, and is the only thing the answer depends on.
  const snapShapePoint = useMemo<SnapShapePoint>(() => {
    const fn = editedDDObject ? getSnapShapePoint(editedDDObject) : undefined;
    return fn ? (p) => fn(p.x, p.y) : NO_SNAP;
  }, [editedDDObject]);

  const invalidate = useThree((s) => s.invalidate);
  const scene = useThree((s) => s.scene);
  const raycaster = useThree((s) => s.raycaster);

  const gestureSequenceRef = useRef<GestureSequenceState | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  // The live shape sequence, mirrored out of the ref into React state purely to
  // trigger the preview's repaint — the authoritative copy stays on the ref.
  // Same role dragCurrent plays for the rectangle band, and likewise exactly one
  // setState per frame.
  const [shapeSequence, setShapeSequence] = useState<ShapeGestureSequence | null>(null);

  // ── Paint brush. Where the nib currently sits, in surface mm, or null for "not
  // on the canvas / nothing to draw". `painting` rides along in the same object
  // rather than being its own useState so a pointermove still costs exactly one
  // setState, the same budget dragCurrent above keeps to.
  //
  // brushPaintingRef is the authoritative copy of that flag: the keydown handler
  // below lives in an effect keyed on dominoColoringId alone, so it would capture
  // a stale useState value but always reads a ref correctly.
  const brushPaintingRef = useRef(false);
  const [brushCursor, setBrushCursor] = useState<{
    x: number;
    y: number;
    painting: boolean;
  } | null>(null);
  /** Dominoes the nib covered last frame, so a frame that swept nothing new skips the redraw. */
  const lastBrushIndicesRef = useRef<number[] | undefined>(undefined);
  // Auto-clears the shortcut buffer after a pause in typing — reset on every
  // keystroke, cleared (and the timer with it) whenever the buffer resolves
  // or gets abandoned some other way (Escape, Space, a new pointer gesture).
  const shortcutTimerRef = useRef<number | undefined>(undefined);
  /** Un-presses the swatch a keyboard pick flashed. See pickSwatchFromKeyboard. */
  const swatchPressTimerRef = useRef<number | undefined>(undefined);

  // Unit-square edge geometry shared by the mode outline and the drag
  // rectangle border, scaled per-use — mirrors SelectionTool.tsx's unitEdges.
  const unitEdges = useMemo(() => new EdgesGeometry(new PlaneGeometry(1, 1)), []);
  useEffect(() => () => unitEdges.dispose(), [unitEdges]);

  // Memoized rather than computed inline: this component re-renders on every
  // pointermove of a rubber-band drag, and modeOutlineRect is a pass over every
  // domino.
  const outlineRect = useMemo(
    () =>
      dominoColoringId && surface
        ? modeOutlineRect(surface, resolveDrawnDominoFaces(dominoColoringId))
        : null,
    // dataVersion/dominoExpanded are deliberate deps despite not appearing
    // above: they are the reactive signals behind the two imperative reads,
    // same pattern as DominoColorPanel's memos. (surface changes whenever the
    // edited element does.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dominoColoringId, surface, dataVersion, dominoExpanded],
  );

  // ── Clipboard: this component is the active cut/copy/paste context while the
  // mode is on. The Ctrl+C/X/V keys themselves are handled once, app-wide, in
  // BuildDesignerScreen — registering here is the whole of this tool's involvement.
  const selectionVersion = useDominoSelectionStore((s) =>
    dominoColoringId ? s.versions[dominoColoringId] : undefined,
  );
  const clipboardHandlers = useMemo(
    () => (dominoColoringId ? makeDominoColorClipboardHandlers() : null),
    // selectionVersion is a deliberate dependency rather than a lint
    // appeasement: re-registering on it is what makes the handlers' canCopy/
    // canCut/canPaste reactive for any UI binding a button to them (see
    // useClipboardCapabilities). The handlers read live state either way.
    [dominoColoringId, selectionVersion],
  );
  useCutCopyHandler(clipboardHandlers?.cutCopy ?? null);
  usePasteHandler(clipboardHandlers?.paste ?? null);

  const cancelSequence = () => {
    const g = gestureSequenceRef.current;
    // A drag — rectangle band or shape alike — previews its selection live, so
    // backing out has to put the pre-sequence selection back. Escape mid-drag
    // must leave no trace.
    if ((g?.dragging || g?.shape) && dominoColoringId) {
      const store = useDominoSelectionStore.getState();
      if (g.before) store.replace(dominoColoringId, g.before);
      else store.clear(dominoColoringId);
    }
    gestureSequenceRef.current = null;
    setDragCurrent(null);
    setShapeSequence(null);
    // Back to the armed shape's idle prompt — the mid-sequence text no longer
    // describes anything. Read imperatively rather than from `shapeDefinition`
    // above: the keydown effect below is keyed on dominoColoringId alone, so the
    // copy of this function it captured would otherwise hold whatever was armed
    // when that effect last ran.
    const st = useStore.getState();
    st.setDominoShapeSelectHint(
      st.dominoShapeSelectId ? getShapeSelect(st.dominoShapeSelectId).hint(undefined) : null,
    );
    invalidate();
  };

  /**
   * Ends a paint stroke — committing everything it painted as one undo entry, or
   * throwing the whole stroke away and putting each domino back to the colour it
   * had. Either way the nib stops being outlined.
   *
   * Nothing to do about the selection here: the press that opened this stroke
   * already cleared it. The hover is deliberately left alone too — the pointer is
   * usually still over the field, so the nib should keep showing what it covers.
   */
  const finishBrushStroke = (commit: boolean) => {
    if (!brushPaintingRef.current) return;
    brushPaintingRef.current = false;
    const st = useStore.getState();
    if (commit) st.endDominoStroke();
    else st.cancelDominoStroke();

    setBrushCursor((cursor) => (cursor ? { ...cursor, painting: false } : cursor));
    invalidate();
  };

  /**
   * Wipes everything a brush is currently showing: any stroke in flight, the nib
   * itself, and its hover footprint. All transient feedback that has stopped
   * meaning anything.
   *
   * It leaves the *selection* alone: that is not the brush's own view. Arming a
   * brush clears the selection, but in setDominoBrush (the paint-brush slice),
   * so that it happens once per pick from the menu rather than whenever this
   * effect runs, which includes a colour arriving for a brush already in hand.
   */
  const resetBrushView = () => {
    finishBrushStroke(false);
    lastBrushIndicesRef.current = undefined;
    setBrushCursor(null);
    if (dominoColoringId) useDominoSelectionStore.getState().clearBrushHover(dominoColoringId);
    invalidate();
  };

  /**
   * Whether a brush has anything to show at all: armed, and with a colour to lay
   * down. Below it is a dependency rather than a test, which is what lets one
   * effect cover both ways a brush can stop showing something.
   */
  const brushCanPaint = brushId !== null && dominoSelectedSwatchId !== null;

  /**
   * The brush starts from a clean build plane whenever what it should be showing
   * changes wholesale — it was armed, disarmed, swapped for the other brush, or
   * a colour was chosen when there had been none. Mirrors the shape-select
   * effect below.
   *
   * Depending on `brushCanPaint` rather than on `dominoSelectedSwatchId` directly
   * is the whole reason this is one effect and not two. The selected swatch
   * changes far more often than this cares about: choosing a *different* colour
   * mid-drawing leaves brushCanPaint true throughout, so nothing resets and the
   * user keeps painting — and choosing one with no brush armed never moves it off
   * false, so picking a colour for an ordinary swatch click can't clear the
   * user's selection. Only the transitions that actually matter to a brush reach
   * the reset.
   *
   * It also runs once at startup, with nothing armed and no DDObject being
   * edited, where every line of the reset is a no-op.
   */
  useEffect(() => {
    resetBrushView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brushId, brushCanPaint]);

  // Changing the armed shape, or returning to Rectangle, abandons any sequence
  // in flight. A variant's state is opaque and private to it, so handing a
  // half-drawn polygon's state to circle's nextStep() would not merely be wrong,
  // it would be untyped — pinning the definition inside ShapeGestureSequence is
  // what makes the mismatch detectable at all.
  useEffect(() => {
    if (gestureSequenceRef.current?.shape) cancelSequence();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapeSelectId]);

  // Arrow-key navigation + Escape. Installed only while in the mode; every
  // handler reads fresh state imperatively (getState()), so dominoColoringId is
  // the only thing that needs to be a dependency.
  useEffect(() => {
    if (!dominoColoringId || subModeOwnsCanvas) return;

    /**
     * Picks a swatch from the keyboard, and makes its button look pressed for a
     * moment so the keystroke reads as the click it stands in for. Without it a
     * shortcut that recolours dominoes gives no feedback in the sidebar at all,
     * and one that recolours nothing looks like it was swallowed.
     *
     * A mouse click needs none of this — CSS :active is the browser's own.
     */
    const pickSwatchFromKeyboard = (swatchId: DominoSwatchId) => {
      const st = useStore.getState();
      st.pickDominoSwatch(swatchId);
      st.setDominoPressedSwatch(swatchId);
      window.clearTimeout(swatchPressTimerRef.current);
      swatchPressTimerRef.current = window.setTimeout(
        () => useStore.getState().setDominoPressedSwatch(null),
        SWATCH_PRESS_FLASH_MS,
      );
    };

    // What the arrow keys step across: the dominoes' faces at their own size,
    // without Expand's room, so the toggle can't change where an arrow goes;
    // and whether the element keeps steps on its rows and columns (a field,
    // and a heck wall, whose staggered rows would otherwise send Left/Right
    // diagonally). Read at the keypress rather than subscribed, so this effect
    // needn't rerun when the element changes.
    const arrowKeyTargets = () => {
      const ddObject = useStore.getState().ddObjects[dominoColoringId];
      const data = useDominoDataStore.getState().get(dominoColoringId);
      if (!ddObject || !data) return undefined;
      return { faces: dominoFaces(ddObject, data), followAxes: getArrowKeysFollowAxes(ddObject) };
    };

    const runPlainArrow = (direction: Direction) => {
      const targets = arrowKeyTargets();
      const entry = useDominoSelectionStore.getState().get(dominoColoringId);
      if (!targets || !entry || entry.selected.size === 0) return;
      const { faces, followAxes } = targets;

      const axis = direction === "+x" || direction === "-x" ? 0 : 1;
      const sign = direction === "+x" || direction === "+y" ? 1 : -1;
      const EPS = 1e-6;

      let refIndex: number | undefined;
      let bestPrimary = -Infinity;
      let bestY = -Infinity;
      let bestX = Infinity;
      for (const i of entry.selected) {
        const x = faces.centers[2 * i];
        const y = faces.centers[2 * i + 1];
        const primary = (axis === 0 ? x : y) * sign;
        const better =
          primary > bestPrimary + EPS ||
          (Math.abs(primary - bestPrimary) <= EPS &&
            (y > bestY + EPS || (Math.abs(y - bestY) <= EPS && x < bestX - EPS)));
        if (better) {
          refIndex = i;
          bestPrimary = primary;
          bestY = y;
          bestX = x;
        }
      }
      if (refIndex === undefined) return;

      const target = nearestInDirection(faces, refIndex, direction, followAxes);
      if (target === undefined) return; // already at the edge

      // A plain arrow deliberately ignores the stored corners — it steps from
      // the extreme domino of the whole selection, found above — and only moves
      // them, so a Shift+Arrow that follows extends from the domino it just
      // landed on.
      useDominoSelectionStore.getState().replace(dominoColoringId, {
        selected: new Set([target]),
        baseSelection: new Set(),
        selectionFixedCornerIndex: target,
        selectionMovingCornerIndex: target,
      });
    };

    const runShiftArrow = (direction: Direction) => {
      const targets = arrowKeyTargets();
      const drawnFaces = resolveDrawnDominoFaces(dominoColoringId);
      const entry = useDominoSelectionStore.getState().get(dominoColoringId);
      if (!targets || !drawnFaces || !entry) return;

      // The moving corner steps as a plain arrow does, but the box it then
      // fills reaches the corners' faces as drawn, Expand included.
      const nextMovingCorner =
        nearestInDirection(
          targets.faces,
          entry.selectionMovingCornerIndex,
          direction,
          targets.followAxes,
        ) ??
        entry.selectionMovingCornerIndex;
      const selected = recomputeFromRect(
        drawnFaces,
        entry.baseSelection,
        entry.selectionFixedCornerIndex,
        nextMovingCorner,
      );
      useDominoSelectionStore.getState().replace(dominoColoringId, {
        selected,
        baseSelection: entry.baseSelection,
        selectionFixedCornerIndex: entry.selectionFixedCornerIndex,
        selectionMovingCornerIndex: nextMovingCorner,
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing =
        !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
      if (typing) return;
      // Ctrl/Cmd+key is a keyboard-shortcut namespace (undo/redo, etc.), not
      // typing — let it fall through untouched, or Ctrl+Z would get read as
      // shortcut-typing "Z" instead of reaching BuildDesignerScreen's undo handler.
      if (e.ctrlKey || e.metaKey) return;

      if (e.key === "Escape") {
        // Escape backs out one layer at a time, each press making exactly one
        // visible change, so nothing is ever lost by surprise:
        //   1. a sequence in progress (rectangle band or shape) → abandon it
        //      and put the previous selection back. The armed shape stays
        //      armed, so it can be drawn again from scratch.
        //   2. otherwise, dominoes selected → clear the selection. An armed
        //      shape or brush stays armed: this rung is about the selection only.
        //   3. otherwise, a shape or brush armed → disarm back to the default
        //      rectangle band. Reached only once nothing is selected, so it is
        //      Escape twice that gets from "circle armed with a selection" back
        //      to Rectangle.
        //   4. otherwise → clear any part-typed shortcut buffer.
        //
        // The *selected* swatch is deliberately not on the ladder at all. It is
        // a choice, not a mode, and it paints nothing by itself; taking it away
        // would only make a brush inert with no visible reason. Leaving the mode
        // is what clears it.
        //
        // The order of rungs 2 and 3 is the whole of the rule. Testing the
        // selection *before* the armed shape is what splits them into separate
        // presses; testing them the other way round would collapse both into
        // one press again, which is what this replaced.
        //
        // The toolbar's Rectangle button is still deliberately different: it is
        // a mode change and keeps the selection, where Escape is a back-out and
        // ends with the selection gone. That now takes two presses rather than
        // one, but the distinction is unchanged.
        //
        // Escape never exits the mode itself; only ModeHintBar's Done/Cancel can.
        if (brushPaintingRef.current) {
          finishBrushStroke(false);
          return;
        }
        if (gestureSequenceRef.current?.dragging || gestureSequenceRef.current?.shape) {
          cancelSequence();
          return;
        }
        // Rung 2 applies with a brush in hand exactly as it does without one.
        // It used to be skipped there, because what was "selected" under a brush
        // was its own hover footprint and the next pointermove put it straight
        // back — a rung making no lasting change. Hover is its own set now
        // (selectionStore), so this only ever sees a selection the user built.
        const st = useStore.getState();
        const entry = useDominoSelectionStore.getState().get(dominoColoringId);
        if (entry && entry.selected.size > 0) {
          useDominoSelectionStore.getState().clear(dominoColoringId);
          return;
        }
        if (st.dominoBrushId) {
          st.setDominoBrush(null);
          return;
        }
        if (st.dominoShapeSelectId) {
          st.setDominoShapeSelect(null);
          return;
        }
        if (st.dominoColorShortcut) st.setDominoColorShortcut("");
        window.clearTimeout(shortcutTimerRef.current);
        return;
      }

      // The two special swatches' keys — the labels the color panel shows on
      // them name exactly these. Routed through pickDominoSwatch so they behave
      // as clicking those two swatches does in every respect: the same undo
      // step, the same colour memory sync, the same empty-selection no-op, they
      // become the selected swatch, and they apply nothing while a paint brush
      // is armed.
      //
      // **Shift+Backspace hides too.** A MacBook keyboard has no forward Delete
      // at all — the key labelled "delete" sends Backspace — so without a second
      // binding, Hide would be unreachable there while Unassign sat under the
      // key a Mac user would reach for to hide something. Shift is free: this
      // handler has already let every Ctrl/Cmd chord fall through, and nothing
      // else here answers to Backspace.
      //
      // SelectionTool has a Delete/Backspace handler of its own with no Shift
      // guard, and the two never both fire: it arms only for activeTool
      // "select", which this mode is never in. Keep that exclusion in mind
      // before loosening either side's arming test.
      if (e.key === "Delete" || e.key === "Backspace") {
        // Backspace would otherwise navigate the page back.
        e.preventDefault();
        const hide = e.key === "Delete" || e.shiftKey;
        pickSwatchFromKeyboard(hide ? HIDE_SWATCH_ID : UNASSIGNED_SWATCH_ID);
        return;
      }

      const direction = DIRECTION_KEYS[e.key];
      if (direction) {
        e.preventDefault();
        if (e.shiftKey) runShiftArrow(direction);
        else runPlainArrow(direction);
        return;
      }

      if (e.key === " ") {
        // Applies the *exact* match for the current buffer, if one exists —
        // disambiguates e.g. "B" from "B1"/"B2" when both are valid prefixes.
        const st = useStore.getState();
        if (st.dominoColorShortcut) {
          const exact = colorableEntriesNow().find(
            (en) => en.shortcut.toUpperCase() === st.dominoColorShortcut,
          );
          if (exact) pickSwatchFromKeyboard(exact.inventoryNumber);
          st.setDominoColorShortcut("");
          window.clearTimeout(shortcutTimerRef.current);
        }
        e.preventDefault();
        return;
      }

      if (e.key.length === 1 && /[a-zA-Z0-9]/.test(e.key)) {
        const st = useStore.getState();
        const colorable = colorableEntriesNow();
        const matchesFor = (buffer: string) =>
          colorable.filter((en) => en.shortcut.toUpperCase().startsWith(buffer));

        let next = (st.dominoColorShortcut + e.key).toUpperCase();
        let matches = matchesFor(next);
        if (matches.length === 0) {
          // No shortcut extends the old buffer with this key — start over
          // from just the new character rather than getting stuck.
          next = e.key.toUpperCase();
          matches = matchesFor(next);
        }

        st.setDominoColorShortcut(next);
        window.clearTimeout(shortcutTimerRef.current);
        shortcutTimerRef.current = window.setTimeout(
          () => useStore.getState().setDominoColorShortcut(""),
          1200,
        );

        if (matches.length === 1) {
          // Typing a shortcut is the keyboard equivalent of clicking the swatch,
          // and goes through the same helper to stay that way — same action, same
          // pressed-button flash.
          pickSwatchFromKeyboard(matches[0].inventoryNumber);
          st.setDominoColorShortcut("");
          window.clearTimeout(shortcutTimerRef.current);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(shortcutTimerRef.current);
      window.clearTimeout(swatchPressTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dominoColoringId, subModeOwnsCanvas]);

  if (!dominoColoringId || !surface || !surfacePlacement) return null;

  // A sub-mode owns the canvas for as long as it is on, so this tool keeps only
  // the frame round the element being edited and gives up everything else — no
  // catch plane, no rubber band, no shape or brush preview.
  //
  // Dropping the catch plane is what hands pointer events cleanly to
  // ImageTransformTool or FieldResizeTool: the one-catch-plane rule this file
  // documents holds because two are never mounted at the same time, rather than
  // being broken by a second plane competing for the same pointerdown. Note the
  // picture is drawn in plenty of situations this test does not catch — showing
  // one no longer means giving up the canvas, which is the whole point of
  // tracing — and in those this tool carries on exactly as if there were no
  // picture.
  if (subModeOwnsCanvas) {
    if (!outlineRect) return null;
    return (
      <group position={surfacePlacement.position} quaternion={surfacePlacement.turn}>
        <lineSegments
          geometry={unitEdges}
          position={[
            outlineRect.x + outlineRect.width / 2,
            outlineRect.y + outlineRect.height / 2,
            OUTLINE_Z,
          ]}
          scale={[outlineRect.width, outlineRect.height, 1]}
        >
          {/* depthTest off is what keeps this visible through an opaque picture:
              it draws over whatever is already there rather than losing the depth
              comparison against a plane the user has put in front of it. */}
          <lineBasicMaterial color={MODE_OUTLINE_COLOR} transparent depthTest={false} />
        </lineSegments>
      </group>
    );
  }

  /** A pointer's world point, in the coloring plane's coordinates, the ones the faces are in. */
  const toSurface = (worldPoint: { x: number; y: number; z: number }) =>
    worldToSurface(surface, worldPoint);

  /**
   * One pointer position under an armed brush — the whole of what a brush does
   * per frame. It draws the nib there, marks whatever the nib covers as hovered,
   * and, while a stroke is open, paints it.
   *
   * Hovering and painting deliberately run the same code and mark the same way.
   * The only difference is the paint call, which is also the only thing that
   * writes anything.
   */
  const trackBrush = (surfacePoint: { x: number; y: number }) => {
    if (!brushDefinition) return;
    // No selected swatch, no nib — the brush shows nothing at all rather than
    // hovering with nothing to lay down.
    if (useStore.getState().dominoSelectedSwatchId === null) return;

    setBrushCursor({ x: surfacePoint.x, y: surfacePoint.y, painting: brushPaintingRef.current });
    invalidate();

    // A brush goes by the faces' centers, which Expand never moves.
    const faces = resolveDrawnDominoFaces(dominoColoringId);
    if (!faces) return;
    const indices = indicesUnderBrush(
      brushDefinition,
      brushSizeMm,
      surfacePoint.x,
      surfacePoint.y,
      faces,
    );

    // Painted before the redraw guard below, never after. The first frame of a
    // stroke usually covers exactly what the last hovering frame covered, so a
    // guarded paint would skip the press itself. Painting the same set twice
    // costs nothing: the shared write path drops every domino already at the
    // target colour.
    if (brushPaintingRef.current) useStore.getState().paintDominoStroke(indices);

    if (lastBrushIndicesRef.current && sameIndices(indices, lastBrushIndicesRef.current)) return;
    lastBrushIndicesRef.current = indices;

    // The hover set, never the selection. Those used to be the same thing, and
    // it was the cause of nearly every awkward rule this file had about brushes:
    // a hover wiped whatever the user had selected on the next mouse move, so
    // Ctrl+A followed by Backspace did nothing, Escape could offer no "clear the
    // selection" rung, and a shortcut key painted the footprint. Keep them apart.
    const selectionStore = useDominoSelectionStore.getState();
    if (indices.length === 0) selectionStore.clearBrushHover(dominoColoringId);
    else selectionStore.setBrushHover(dominoColoringId, indices);
  };

  /**
   * The nib goes away when the pointer leaves the canvas, and takes its hover
   * footprint with it — there is no nib left for those white boxes to belong to.
   * The user's own selection stays, untouched.
   *
   * A stroke still in progress is committed rather than carried across the
   * boundary. Nothing captures the pointer, so a button released outside the
   * canvas never reaches this component at all — the stroke would stay open and
   * quietly resume painting the moment the pointer came back, with the button
   * long since up. Ending it here is both the safe answer and the expected one.
   */
  const onPointerLeave = () => {
    if (!brushDefinition) return;
    finishBrushStroke(true);
    lastBrushIndicesRef.current = undefined;
    setBrushCursor(null);
    useDominoSelectionStore.getState().clearBrushHover(dominoColoringId);
    invalidate();
  };

  /**
   * The selection the armed shape's current state implies. Mirrors resolveDrag
   * below — same sameIndices skip, same shared tail — with the shape's own
   * containment test and control points in place of the rectangle's.
   */
  const resolveShapeToSelection = (
    faces: DominoFaces,
    g: GestureSequenceState,
    sequence: ShapeGestureSequence,
    force: boolean,
  ): DominoSelectionEntry | null => {
    const indices = indicesInShape(sequence.definition, sequence.state, faces);
    if (!force && g.lastIndices && sameIndices(indices, g.lastIndices)) return null;
    g.lastIndices = indices;
    const points = sequence.definition.controlPoints(sequence.state);
    return selectionFrom(faces, indices, {
      before: g.before,
      selectionGestureMode: g.selectionGestureMode,
      selectionFixedCornerPoint: points.selectionFixedCornerPoint,
      selectionMovingCornerPoint: points.selectionMovingCornerPoint,
    });
  };

  /**
   * Feeds one pointer event to the armed shape and applies whatever it decided.
   * Returns false only for "ignore", which is the caller's signal to fall
   * through to the plain click semantics below — circle never returns it, but a
   * future variant may.
   */
  const runNextStep = (
    g: GestureSequenceState,
    kind: ShapeSelectEvent["kind"],
    surfacePoint: { x: number; y: number },
  ): boolean => {
    if (!shapeDefinition) return false;
    const step = shapeDefinition.nextStep(
      { kind, point: surfacePoint, origin: g.startOnSurface, dragging: g.dragging },
      g.shape?.state,
      snapShapePoint,
    );
    if (step.status === "ignore") return false;

    const sequence: ShapeGestureSequence = { definition: shapeDefinition, state: step.state };
    g.shape = sequence;
    setShapeSequence(sequence);

    // A shape goes by the faces' centers, which Expand never moves, so the
    // faces as drawn serve as well as any (and are already worked out).
    const faces = resolveDrawnDominoFaces(dominoColoringId);
    if (faces) {
      const entry = resolveShapeToSelection(faces, g, sequence, step.status === "done");
      if (entry) useDominoSelectionStore.getState().replace(dominoColoringId, entry);
    }

    // A variant's hint can change stage mid-sequence. Written only when it
    // actually differs, so a per-pointermove step costs a string compare rather
    // than a store write.
    const st = useStore.getState();
    const nextHint = shapeDefinition.hint(step.state);
    if (st.dominoShapeSelectHint !== nextHint) st.setDominoShapeSelectHint(nextHint);

    if (step.status === "done") {
      gestureSequenceRef.current = null;
      setShapeSequence(null);
      // Arming is sticky: the tool stays armed for the next shape. Only Escape,
      // or the toolbar's Rectangle button, disarms.
      st.setDominoShapeSelectHint(shapeDefinition.hint(undefined));
      invalidate();
    }
    return true;
  };

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    // A new pointer gesture abandons any in-progress shortcut typing.
    if (useStore.getState().dominoColorShortcut) useStore.getState().setDominoColorShortcut("");
    window.clearTimeout(shortcutTimerRef.current);

    // A brush owns the press outright — no gesture sequence, and no
    // DRAG_THRESHOLD_MM, which exists to keep a press that never moves a click.
    // A brush has no click semantics to protect: pressing and releasing without
    // moving is a dab of paint, and that is exactly what the user asked for.
    if (brushDefinition) {
      // With no swatch selected the brush is inert — it draws no nib and paints
      // nothing — so a press must not put it into painting mode either. This
      // stays ahead of the clear below: an inert brush has no business throwing
      // away a selection the user built up.
      if (useStore.getState().dominoSelectedSwatchId === null) return;
      // Starting to paint is what discards the selection. Up to this moment it
      // survives everything — arming the brush, moving the pointer over the
      // field, clicking swatches — so Ctrl+A then Backspace clears a field, and
      // a patch picked out beforehand is still there to colour. From here on only
      // what the nib passes over gets painted.
      useDominoSelectionStore.getState().clear(dominoColoringId);
      brushPaintingRef.current = true;
      useStore.getState().beginDominoStroke();
      trackBrush(toSurface(e.point));
      return;
    }

    // A multi-click sequence stays open across pointerup, so a press with one
    // still in flight continues it rather than starting over. Reusing the same
    // GestureSequenceState is what pins `selectionGestureMode` and `before` to the
    // sequence's FIRST press, which is what makes Ctrl mean "add this whole shape"
    // and Alt "remove this whole shape".
    const live = gestureSequenceRef.current;
    if (live?.shape) {
      runNextStep(live, "press", toSurface(e.point));
      return;
    }

    // A rubber band whose pointerup never arrived. Nothing captures the pointer,
    // so a button released outside the canvas is never delivered here and the
    // band is left open. onPointerMove is not gated on the button being down, so
    // it has gone on tracking the cursor ever since — meaning the rectangle on
    // screen right now is one the user drew and can see, and this press finishes
    // it rather than throwing it away.
    //
    // Without this the fresh gesture below would overwrite the band, and this
    // press's own pointerup would fall into the plain-click branches: an empty
    // spot would clear the selection outright.
    //
    // Closing on the press rather than the release, the same way a multi-step
    // shape does. The trailing pointerup then arrives with the gesture already
    // gone, which onPointerUp's existing `if (!g) return` absorbs.
    if (live?.dragging) {
      const entry = resolveDragToSelection(live, toSurface(e.point), true);
      if (entry) useDominoSelectionStore.getState().replace(dominoColoringId, entry);
      gestureSequenceRef.current = null;
      setDragCurrent(null);
      invalidate();
      return;
    }

    const g: GestureSequenceState = {
      startOnSurface: toSurface(e.point),
      // Needed whatever is armed: a press that never travels far enough to
      // become a shape ends up in onPointerUp's plain click branches, which
      // select this domino.
      startIndex: hitDominoIndex(scene, raycaster, dominoColoringId),
      // Alt is tested before the add modifier, so holding both deselects. The
      // two ask for opposite things, and the preview colours have to agree with
      // whichever one wins — showing the white "adding" colours while dominoes
      // were being removed would read as a bug. Which key *is* the add modifier
      // differs by platform, which is isAddModifier's whole job: Ctrl on
      // Windows, Command on a Mac, where Ctrl+click is the system's own
      // secondary click and cannot mean anything here.
      selectionGestureMode: e.altKey ? "remove" : isAddModifier(e) ? "add" : "replace",
      dragging: false,
      before: useDominoSelectionStore.getState().get(dominoColoringId),
      lastIndices: undefined,
      shape: null,
    };
    gestureSequenceRef.current = g;
    // Deliberately does NOT start an armed shape here. A shape only begins once
    // the pointer has actually travelled (see onPointerMove), so that a press
    // which never moves stays an ordinary click — selecting the domino under it,
    // exactly as it would with the rectangle band. Starting the shape on the
    // press is what used to make single-domino clicking unavailable whenever
    // anything was armed.
  };

  /**
   * The selection a rubber-band drag ending at `endOnSurface` produces — run on
   * every pointermove so the outlines preview live, and once more at pointerup.
   * It is therefore a pure function of the gesture and never of the stored
   * selection, which after the first frame holds this same drag's preview.
   *
   * Returns null when the box swept exactly the same dominoes as the previous
   * frame, so an unchanged drag costs one integer compare instead of a full
   * redraw. `force` skips that shortcut for the final resolve at pointerup.
   */
  const resolveDragToSelection = (
    g: GestureSequenceState,
    endOnSurface: { x: number; y: number },
    force: boolean,
  ): DominoSelectionEntry | null => {
    // The faces as drawn, Expand included, since the box is tested against
    // what the user sees.
    const faces = resolveDrawnDominoFaces(dominoColoringId);
    if (!faces) return null;
    // Both corners are already in the surface coordinates the faces are in, so
    // the box can be measured against them directly.
    const startOnSurface = g.startOnSurface;
    const rect: Rect = {
      minX: Math.min(startOnSurface.x, endOnSurface.x),
      maxX: Math.max(startOnSurface.x, endOnSurface.x),
      minY: Math.min(startOnSurface.y, endOnSurface.y),
      maxY: Math.max(startOnSurface.y, endOnSurface.y),
    };
    const touched = touchedIndices(faces, rect);
    if (!force && g.lastIndices && sameIndices(touched, g.lastIndices)) return null;
    g.lastIndices = touched;

    // The Ctrl union and the corner seeding are shared with every shape-select
    // variant (shape-select/dispatcher.ts) so the two can't drift. The corners
    // track the drag's actual start/end points, not the rectangle's normalized
    // corners, so Shift+Arrow always extends from wherever the gesture ended,
    // whichever corner that geometrically was — mirrors Excel's
    // click-drag-then-shift-arrow behavior.
    return selectionFrom(faces, touched, {
      before: g.before,
      selectionGestureMode: g.selectionGestureMode,
      selectionFixedCornerPoint: startOnSurface,
      selectionMovingCornerPoint: endOnSurface,
    });
  };

  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    // Above the gesture check below, and that is the point: every other gesture
    // in this file starts with a press, so a move with nothing in flight is a
    // no-op. A brush is the one tool that has to follow the pointer with the
    // button up, to show what it would paint.
    const surfacePoint = toSurface(e.point);
    if (brushDefinition) {
      trackBrush(surfacePoint);
      return;
    }

    const g = gestureSequenceRef.current;
    if (!g) return;
    const dx = surfacePoint.x - g.startOnSurface.x;
    const dy = surfacePoint.y - g.startOnSurface.y;
    if (!g.dragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_MM) g.dragging = true;

    if (shapeDefinition) {
      // Opening the sequence is gated on g.dragging, but only for its very
      // first step: until the pointer has travelled DRAG_THRESHOLD_MM the
      // gesture is still a possible click, and a click has to reach the plain
      // branches in onPointerUp so it selects the domino under it. Once the
      // sequence is open every move is passed straight through, ungated — which
      // is what lets a multi-stage variant track the cursor between clicks with
      // the button up.
      if (!g.shape) {
        if (!g.dragging) return;
        // A variant that answered "ignore" has declined the gesture; leave it to
        // the click branches rather than pressing on with a move it never saw a
        // press for. Nothing declines today.
        if (!runNextStep(g, "press", surfacePoint)) return;
      }
      runNextStep(g, "move", surfacePoint);
      return;
    }

    if (!g.dragging) return;
    setDragCurrent(surfacePoint);

    // Preview which dominoes the box has swept so far. Nothing here paints:
    // a selection gesture only ever changes which dominoes are selected.
    const entry = resolveDragToSelection(g, surfacePoint, false);
    if (entry) useDominoSelectionStore.getState().replace(dominoColoringId, entry);
  };

  const onPointerUp = (e: ThreeEvent<PointerEvent>) => {
    // Releasing is where a stroke becomes history: everything painted since the
    // press lands as a single undoable operation, so Ctrl+Z takes back the whole
    // stroke rather than one flick of it.
    if (brushDefinition) {
      finishBrushStroke(true);
      return;
    }

    const g = gestureSequenceRef.current;
    if (!g) return;

    // g.shape is the load-bearing part: a press that never travelled far enough
    // to open a sequence falls straight through to the click branches below,
    // which is the whole of "a click behaves the same whatever is armed".
    if (shapeDefinition && g.shape && runNextStep(g, "release", toSurface(e.point))) {
      // "done" — runNextStep already committed the selection and ended the
      // sequence. "active" — a multi-click sequence still accumulating, so the
      // ref deliberately stays alive for the next press.
      setDragCurrent(null);
      invalidate();
      return;
    }

    // No shape armed, a shape armed but never started by this gesture, or the
    // variant returned "ignore": the original four branches, unchanged.
    gestureSequenceRef.current = null;

    const data = useDominoDataStore.getState().get(dominoColoringId);
    const selectionStore = useDominoSelectionStore.getState();

    if (data) {
      if (g.dragging) {
        // Same resolve the live preview has been running; forced, so the final
        // state is committed even if this frame swept nothing new.
        const entry = resolveDragToSelection(g, toSurface(e.point), true);
        if (entry) selectionStore.replace(dominoColoringId, entry);
      } else if (g.selectionGestureMode === "remove") {
        // Alt was held, but this was a click rather than a drag. If the domino
        // clicked on was selected, take it back out of the selection; do
        // nothing otherwise.
        //
        // Deliberately its own branch rather than falling through to the click
        // branches below: those would replace the whole selection with the
        // single domino under the cursor, and an Alt+click on empty space would
        // clear the selection outright — both the opposite of what someone
        // holding Alt is asking for.
        //
        // Nothing to do at all when there is no selection entry for this field
        // yet, which is also what keeps the two corner reads below safe. Note
        // the index test is against undefined, not truthiness: index 0 is the
        // field's first domino, not a missing one.
        const prevEntry = selectionStore.get(dominoColoringId);
        if (prevEntry && g.startIndex !== undefined && prevEntry.selected.has(g.startIndex)) {
          const selected = new Set(prevEntry.selected);
          selected.delete(g.startIndex);

          // The two corners carry over untouched: nothing was *added* for a
          // following Shift+Arrow to extend from, and pointing a corner at the
          // domino that just left the selection would be meaningless.
          selectionStore.replace(dominoColoringId, {
            selected,
            baseSelection: new Set(selected),
            selectionFixedCornerIndex: prevEntry.selectionFixedCornerIndex,
            selectionMovingCornerIndex: prevEntry.selectionMovingCornerIndex,
          });
        }
      } else if (g.startIndex === undefined) {
        // Click on empty space.
        if (g.selectionGestureMode !== "add") selectionStore.clear(dominoColoringId);
      } else if (g.selectionGestureMode === "add") {
        // Toggle in/out of the current selection. The corners only move on
        // toggle-on — pointing them at a domino that just got deselected would
        // be meaningless for a future Shift+Arrow.

        const prevEntry = selectionStore.get(dominoColoringId);
        const selected = new Set(prevEntry?.selected ?? []);
        const wasSelected = selected.has(g.startIndex);
        if (wasSelected) selected.delete(g.startIndex);
        else selected.add(g.startIndex);

        selectionStore.replace(dominoColoringId, {
          selected,
          baseSelection: new Set(selected),
          selectionFixedCornerIndex: wasSelected
            ? prevEntry!.selectionFixedCornerIndex
            : g.startIndex,
          selectionMovingCornerIndex: wasSelected
            ? prevEntry!.selectionMovingCornerIndex
            : g.startIndex,
        });
      } else {
        // Plain click: replace the whole selection with just this domino.
        selectionStore.replace(dominoColoringId, {
          selected: new Set([g.startIndex]),
          baseSelection: new Set(),
          selectionFixedCornerIndex: g.startIndex,
          selectionMovingCornerIndex: g.startIndex,
        });
      }
    }

    setDragCurrent(null);
    invalidate();
  };

  // Capitalised local binding: JSX can't render a member expression as a
  // component.
  const ShapePreview = shapeSequence?.definition.Preview;
  const BrushPreview = brushDefinition?.Preview;

  // Which colours the region being swept out draws itself in — white while it
  // is selecting, dark while Alt is deselecting. Read straight off the ref, the
  // same way dragStart below is: the ref is always populated before the render
  // that setDragCurrent/setShapeSequence triggers. Defaults to the selecting
  // colours between gestures, when there is no region on screen to colour.
  //
  // Handed to both the rectangle band's own materials and the armed shape's
  // Preview, so the two can never disagree about what a colour means.
  const previewStyle = previewStyleFor(
    gestureSequenceRef.current?.selectionGestureMode ?? "replace",
  );

  const dragStart = gestureSequenceRef.current?.startOnSurface;
  const dragRect: Bounds | null =
    dragCurrent && dragStart && !shapeDefinition
      ? {
          x: Math.min(dragStart.x, dragCurrent.x),
          y: Math.min(dragStart.y, dragCurrent.y),
          width: Math.abs(dragStart.x - dragCurrent.x),
          height: Math.abs(dragStart.y - dragCurrent.y),
        }
      : null;

  return (
    // Everything this tool draws is in the edited element's coloring plane's
    // coordinates, the ones its faces are in, so it all sits inside one <group>
    // carrying the plane's place and turn — the same place and turn
    // dominoes/modeller.tsx draws the dominoes (or a fall wall's tiles) with.
    // For a field the turn is none and the place is its corner; for a heck wall
    // the group leans back with the wall's face, and for a fall wall it stands
    // up across the front, so the band, the shapes and the nib lie on it.
    <group position={surfacePlacement.position} quaternion={surfacePlacement.turn}>
      {/* Light grey, no-fill context indicator — this DDObject's dominoes are
          being edited. No resize handles: nothing in this pass changes the
          field's own shape from inside the mode. Drawn a fixed margin off the
          dominoes rather than on the element's bounds, so it clears them by the
          same gap whether or not the Expand toggle is on — see modeOutlineRect. */}
      {outlineRect && (
        <lineSegments
          geometry={unitEdges}
          position={[
            outlineRect.x + outlineRect.width / 2,
            outlineRect.y + outlineRect.height / 2,
            OUTLINE_Z,
          ]}
          scale={[outlineRect.width, outlineRect.height, 1]}
        >
          <lineBasicMaterial color={MODE_OUTLINE_COLOR} transparent depthTest={false} />
        </lineSegments>
      )}

      {/* Catches every gesture in the mode — well beyond the build plane, not
          just the field's own footprint, so a selection can start and end
          anywhere (see CATCH_SIZE). Transparent, not invisible, so it still
          raycasts. Lies on the element's surface, centered on it, which is what
          the camera faces in this mode. One plane rather than a second mounted
          mid-gesture, so no two handler meshes ever compete for the same
          pointerdown. */}
      <mesh
        position={[surface.width / 2, surface.height / 2, CATCH_Z]}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
      >
        <planeGeometry args={[CATCH_SIZE, CATCH_SIZE]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {dragRect && dragRect.width > 0 && dragRect.height > 0 && (
        <>
          <mesh
            position={[dragRect.x + dragRect.width / 2, dragRect.y + dragRect.height / 2, PREVIEW_FILL_Z]}
            renderOrder={PREVIEW_ORDER}
          >
            <planeGeometry args={[dragRect.width, dragRect.height]} />
            <meshBasicMaterial
              color={previewStyle.fillColor}
              transparent
              opacity={previewStyle.fillOpacity}
              depthTest={false}
              depthWrite={false}
            />
          </mesh>
          <lineSegments
            geometry={unitEdges}
            position={[dragRect.x + dragRect.width / 2, dragRect.y + dragRect.height / 2, PREVIEW_BORDER_Z]}
            scale={[dragRect.width, dragRect.height, 1]}
            renderOrder={PREVIEW_BORDER_ORDER}
          >
            <lineBasicMaterial color={previewStyle.borderColor} transparent depthTest={false} />
          </lineSegments>
        </>
      )}

      {/* The armed shape's own live preview, drawn in the surface coordinates
          its state is in. The surface group round everything here is the whole
          of the conversion to the world, done once for every variant rather
          than each of them doing it and one eventually getting it wrong. */}
      {ShapePreview && shapeSequence && (
        <ShapePreview state={shapeSequence.state} previewStyle={previewStyle} />
      )}

      {/* The armed brush's nib, sitting under the cursor. A nib simply follows
          the pointer, and is just as happy off the edge of the field as on it.

          Outlined only while a stroke is open. Without the outline it reads as
          "this is what you would paint"; with it, as "you are painting". */}
      {BrushPreview && brushCursor && (
        <group position={[brushCursor.x, brushCursor.y, 0]}>
          <BrushPreview sizeMm={brushSizeMm} outlined={brushCursor.painting} />
        </group>
      )}
    </group>
  );
}