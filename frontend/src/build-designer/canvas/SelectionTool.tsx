import { useEffect, useMemo, useRef, useState } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { useShallow } from "zustand/shallow";
import {
  DoubleSide,
  EdgesGeometry,
  Mesh,
  Plane,
  PlaneGeometry,
  Vector3,
  type Intersection,
  type Raycaster,
} from "three";

import { useStore } from "@/store";
import {
  applyDDObjectBounds,
  coloringPlaneStandsOffBuildPlane,
  ddObjectTurnTransform,
  getDDObjectBounds,
  getDDObjectWorldBounds,
  getPickPlane,
  getResizeHandles,
  isDDObjectSelectable,
  isDominoColorable,
  keepTurnedElementInPlace,
} from "@/build-designer/object-types/registry";
import {
  boundsMiddle,
  ROTATION_SNAP_DEGREES,
  rotationWithinHalfTurn,
  storedRotation,
  turnDegreesCounterclockwise,
  turnPointAbout,
  turnRadians,
} from "@/build-designer/object-types/turnOnPlane";
import RotateHandleMesh, { ROTATE_DRAG_CURSOR } from "./RotateHandleMesh";
import { surfaceTransform } from "@/build-designer/dominoes/surfaceTransform";
import type { DDObject } from "@/build-designer/object-types/registry";
import type { DDObjectId } from "@/build-designer/object-types/base";
import type { Bounds } from "@/types";
import { allowedBuildPlaneRect } from "@/build-designer/build-model/buildPlaneResize";
import { moveRect, rectLiesWithin, resizeRect, type ResizeHandleId } from "./resizeHandles";
import ResizeHandleMeshes, { handleCursor } from "./ResizeHandleMeshes";

// Z layering, lowest first. Picking planes sit just above the build plane (a
// domino in front of them is a no-handler mesh, so the ray still reaches the
// plane behind it); an element whose dominoes stand off the plane gets a
// second one on its domino surface (see PickPlane). The visible overlay draws
// with depthTest off + a high renderOrder instead of a tall z, so it floats
// over the standing dominoes without this generic tool needing to know how
// tall a domino is.
//
// The build plane's own handles sit under the elements' click targets. A
// handle straddles the plane's edge, so the half outside the plane can always
// be grabbed, while a press on an element lying against that edge still moves
// the element rather than resizing the plane.
const BACKDROP_Z = 0.4;
const PLANE_HANDLE_Z = 0.45;
const PICK_Z = 0.5;
const FILL_Z = 1;
const BORDER_Z = 1.01;
const HANDLE_Z = 1.5;
const CATCH_Z = 2;

// Render order for the depthTest-off overlay pieces (higher = later = on top).
const PLANE_HANDLE_ORDER = 9;
const FILL_ORDER = 10;
const BORDER_ORDER = 11;
const HANDLE_ORDER = 12;

const PLANE_HANDLE_COLOR = "#7d8590";
const PLANE_PREVIEW_COLOR = "#3246f9";

// Huge transparent plane mounted only while dragging, so pointer move/up keep
// arriving even when the cursor leaves the small handle it grabbed — the same
// role CreateByRegionTool's full-footprint pick plane plays for a placement drag.
const CATCH_SIZE = 1_000_000;

/**
 * How far, in screen pixels, the pointer must travel before a press becomes a
 * drag. Below it nothing moves, so a click or a double-click can never nudge an
 * element by a fraction of a millimetre — which matters now that pressing on an
 * element starts a move straight away.
 */
const DRAG_THRESHOLD_PIXELS = 4;

/**
 * Which mesh a hover cursor belongs to: the selection's fill (the move target),
 * its eight resize handles (one owner for all of them), the build plane's eight
 * handles (likewise), or one selectable child's PickPlane. See cursorOwnerRef
 * for what this is for.
 */
type CursorOwner =
  | { kind: "pick"; id: DDObjectId }
  | { kind: "fill" }
  | { kind: "handle" }
  | { kind: "rotateHandle" }
  | { kind: "planeHandle" };

const FILL_CURSOR: CursorOwner = { kind: "fill" };
const HANDLE_CURSOR: CursorOwner = { kind: "handle" };
const ROTATE_HANDLE_OWNER: CursorOwner = { kind: "rotateHandle" };
const PLANE_HANDLE_CURSOR: CursorOwner = { kind: "planeHandle" };

// The horizontal plane at CATCH_Z, where the mid-drag catch plane meets the
// pointer. Plane(normal, constant) holds the points p with normal·p + constant
// = 0, here z = CATCH_Z.
const CATCH_HEIGHT_PLANE = new Plane(new Vector3(0, 0, 1), -CATCH_Z);
const scratchCatchPoint = new Vector3();

/**
 * Where a press's ray crosses the catch plane's height, in build-plane mm.
 *
 * A drag measures its movement as the catch plane's pointer points minus this
 * start, so the two must be found at the same height. The point the press
 * itself landed on (`e.point`) can be far from it: a press on a heck wall's
 * tilted face lands well up off the floor, and in a tilted view that point
 * sits over a different part of the build plane than the catch plane's, which
 * made the wall jump when the drag began. `e.ray` is the line from the camera
 * through the pointer. It only misses the plane when the view is exactly edge-on;
 * then the landing point is the best there is.
 */
function pointAtCatchHeight(e: ThreeEvent<PointerEvent>): { x: number; y: number } {
  const crossing = e.ray.intersectPlane(CATCH_HEIGHT_PLANE, scratchCatchPoint);
  return crossing ? { x: crossing.x, y: crossing.y } : { x: e.point.x, y: e.point.y };
}

/** Whether two owners name the same mesh. A PickPlane's is made afresh each time, so ids are compared. */
function sameCursorOwner(first: CursorOwner | null, second: CursorOwner): boolean {
  if (!first || first.kind !== second.kind) return false;
  return first.kind !== "pick" || second.kind !== "pick" || first.id === second.id;
}

interface DragState {
  pointerStart: { x: number; y: number };
  original: Bounds;
  originalObject: DDObject;
  handle: ResizeHandleId | "move" | "rotate";
  /**
   * For a drag on the rotate handle: the point the element turns about, and
   * the pointer's direction from it at the press, in radians counterclockwise.
   */
  turn?: { pivot: { x: number; y: number }; startAngle: number };
  /** DRAG_THRESHOLD_PIXELS in build-plane mm, at the zoom the drag began at. */
  thresholdMm: number;
  /** Whether the pointer has gone past the threshold yet; nothing moves until it has. */
  pastThreshold: boolean;
}

/**
 * A drag on one of the build plane's handles. Unlike an element's drag, it
 * changes nothing in the store until it ends: the plane is only outlined at
 * its new size meanwhile, because a west or south change moves every element
 * and pans the view, which would make the picture jump on every frame.
 */
interface PlaneDragState {
  pointerStart: { x: number; y: number };
  handle: ResizeHandleId;
  /** DRAG_THRESHOLD_PIXELS in build-plane mm, at the zoom the drag began at. */
  thresholdMm: number;
  /** Whether the pointer has gone past the threshold yet; nothing is outlined until it has. */
  pastThreshold: boolean;
  /**
   * The rectangle the pointer last asked for, in the plane's present
   * coordinates, before any limit is applied; null until the threshold is
   * passed. resizeBuildPlane applies the limits itself on release.
   */
  requested: Bounds | null;
}

/**
 * Generic selection + direct-manipulation for the Select tool. Lives inside the
 * <Canvas>, and works for any DDObject the registry reports as selectable with a
 * footprint — it never references a concrete type. It draws a light-gray overlay
 * over the selected object's bounds, offers move (drag the body) and resize (drag
 * a corner/edge), and deletes on the Delete key.
 *
 * It mirrors CreateByRegionTool's conventions: build-plane-mm coordinates from
 * `event.point`, transparent-not-invisible pick meshes, useShallow on any
 * bounds-returning selector (getDDObjectBounds allocates fresh each call, which
 * loops useSyncExternalStore — React #185), and a left-button guard so right-drag
 * still pans. The two tools are mutually exclusive: this arms only for the Select
 * tool, CreateByRegionTool only for tools that declare an elementType.
 */
export default function SelectionTool() {
  const activeTool = useStore((s) => s.activeTool);
  const editing = useStore((s) => s.editingDDObjectId !== null);
  const selectDDObject = useStore((s) => s.selectDDObject);
  const enterDominoColoring = useStore((s) => s.enterDominoColoring);
  const rootBounds = useStore(
    useShallow((s) => getDDObjectBounds(s.ddObjects[s.rootId])),
  );
  const childIds = useStore(
    useShallow((s) => {
      const root = s.ddObjects[s.rootId];
      return "children" in root ? root.children : [];
    }),
  );
  // The store's own stable reference (not a computed object), so no useShallow.
  const selected = useStore((s) =>
    s.selectedDDObjectId ? s.ddObjects[s.selectedDDObjectId] ?? null : null,
  );

  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);

  // dragRef is the source of truth read by every handler (no stale closures);
  // `dragging` only exists to mount the catch plane and repaint.
  const dragRef = useRef<DragState | null>(null);
  const [dragging, setDragging] = useState(false);

  // The same pair for a drag on one of the build plane's handles, plus the
  // outline of the plane at the size it would take if let go now (null until
  // the drag passes its threshold).
  const planeDragRef = useRef<PlaneDragState | null>(null);
  const [planeDragging, setPlaneDragging] = useState(false);
  const [planePreview, setPlanePreview] = useState<Bounds | null>(null);

  // Unit-square edge geometry, scaled per selection — so a live resize doesn't
  // churn a new geometry every frame.
  const unitEdges = useMemo(() => new EdgesGeometry(new PlaneGeometry(1, 1)), []);
  useEffect(() => () => unitEdges.dispose(), [unitEdges]);

  const armed = activeTool === "select" && !editing && !!rootBounds;

  /**
   * Which mesh's hover the canvas cursor currently belongs to, or null when
   * nothing holds it.
   *
   * A hover cursor is normally cleared by the same mesh's own onPointerOut —
   * but a mesh deleted, deselected or disarmed out from under the pointer never
   * gets one: R3F derives pointerout by diffing raycast hits between pointer
   * events, and an object removed from the scene is never diffed against. (The
   * Delete key is the worst case: it fires from a keydown handler, so there is
   * no pointer event at all.) The cursor it set would then sit on the canvas
   * indefinitely — and because this is an inline style on the <canvas> itself,
   * it outranks the inherited `cursor: crosshair` from .canvasAreaPlacing, so a
   * stranded hand survives even a subsequent placement drag.
   *
   * The effect below re-checks instead. This token is what keeps that re-check
   * from clearing a cursor some *other*, still-hovered mesh has since set.
   */
  const cursorOwnerRef = useRef<CursorOwner | null>(null);

  const setCursor = (owner: CursorOwner | null, c: string) => {
    cursorOwnerRef.current = c === "" ? null : owner;
    gl.domElement.style.cursor = c;
  };

  /**
   * A mesh's pointerout: clears the cursor only if that mesh is the one that
   * set it. A pointerout can arrive after another mesh has already taken the
   * cursor over: when a handle is hovered it stops the event reaching the
   * meshes behind it (see ResizeHandleMeshes), and R3F then sends those meshes
   * a pointerout *after* the handle's pointerover. Clearing unconditionally
   * there wiped the handle's resize cursor the moment it crossed the edge of
   * the element.
   */
  const releaseCursor = (owner: CursorOwner) => {
    if (sameCursorOwner(cursorOwnerRef.current, owner)) setCursor(null, "");
  };

  const endDrag = (restore: boolean) => {
    const d = dragRef.current;
    if (restore && d) {
      // Put the whole object back — counts may have changed during the drag,
      // so restoring just the bounds would leave them inconsistent.
      useStore.getState().updateDDObject(d.originalObject.id, d.originalObject);
    } else if (d) {
      // A successful drop: the live updateDDObject calls during the drag
      // already left the final state in place, so this only records the
      // gesture as one undo step (store no-ops on a zero-distance drag).
      const s = useStore.getState();
      const current = s.ddObjects[d.originalObject.id];
      if (current) s.recordTransform(d.originalObject, current);
    }
    dragRef.current = null;
    setDragging(false);
    setCursor(null, "");
    useStore.getState().setRotateDragDegrees(null);
    invalidate();
  };

  /**
   * Ends a drag on a build plane handle. `apply` resizes the plane to where the
   * drag got to, as one undo step; otherwise (Esc) nothing happens at all,
   * since nothing was written while dragging.
   */
  const endPlaneDrag = (apply: boolean) => {
    const planeDrag = planeDragRef.current;
    if (apply && planeDrag?.requested) {
      useStore.getState().resizeBuildPlane(planeDrag.requested);
    }
    planeDragRef.current = null;
    setPlaneDragging(false);
    setPlanePreview(null);
    useStore.getState().setBuildPlaneDragSize(null);
    setCursor(null, "");
    invalidate();
  };

  // Delete removes the selection; Escape cancels a drag or, when idle, deselects.
  // Installed only while armed, like CreateByRegionTool's Escape handler.
  useEffect(() => {
    if (!armed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing =
        !!el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.isContentEditable);
      if (typing) return;

      const s = useStore.getState();
      if (e.key === "Escape") {
        if (dragRef.current) endDrag(true);
        else if (planeDragRef.current) endPlaneDrag(false);
        else if (s.selectedDDObjectId) s.selectDDObject(null);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && s.selectedDDObjectId) {
        e.preventDefault();
        s.removeDDObject(s.selectedDDObjectId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armed]);

  // Losing arm mid-drag (a dialog opened, the tool switched) must not strand it.
  // A plane drag is dropped rather than applied: the user never let go of it.
  useEffect(() => {
    if (!armed && dragRef.current) endDrag(false);
    if (!armed && planeDragRef.current) endPlaneDrag(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armed]);

  // Release a hover cursor whose mesh has gone away — deleted, deselected, or
  // unmounted by the tool disarming. See cursorOwnerRef for why no pointerout
  // ever arrives to do it. Skipped mid-drag: the cursor belongs to the drag
  // then, and endDrag clears it.
  //
  // The three deps are exactly the reactive signals for the three ways a setter
  // can vanish — `armed` (tool switch, dialog opened, entering domino coloring),
  // `selected` (the fill and handles exist only while something is selected),
  // and `childIds` (a delete strips the id from the root's children, which is
  // what unmounts that object's PickPlane). ddObjects is read imperatively
  // rather than subscribed: childIds is already the signal, so a second
  // subscription would only add re-renders.
  useEffect(() => {
    const owner = cursorOwnerRef.current;
    if (!owner || dragRef.current || planeDragRef.current) return;
    // The plane's handles are there whenever the tool is armed; a PickPlane
    // while its element exists; the fill and the element's handles while
    // something is selected.
    let ownerStillThere: boolean;
    if (owner.kind === "planeHandle") ownerStillThere = true;
    else if (owner.kind === "pick") ownerStillThere = !!useStore.getState().ddObjects[owner.id];
    else ownerStillThere = !!selected;
    const stillThere = armed && ownerStillThere;
    if (!stillThere) setCursor(null, "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armed, selected, childIds]);

  if (!armed) return null;
  const root = rootBounds!;

  const selectedBounds =
    selected && isDDObjectSelectable(selected)
      ? getDDObjectBounds(selected)
      : undefined;

  /**
   * Starts a move or a resize of `ddObject`. Takes the element rather than
   * reading `selected`, because a press on an element that isn't selected yet
   * selects it and starts moving it in the same event — before this component
   * has re-rendered with it as the selection.
   */
  const beginDrag = (
    handle: ResizeHandleId | "move" | "rotate",
    ddObject: DDObject,
    bounds: Bounds,
    e: ThreeEvent<PointerEvent>,
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const pointerStart = pointAtCatchHeight(e);
    // The element turns about its middle, which a turn doesn't move.
    const pivot = boundsMiddle(bounds);
    dragRef.current = {
      pointerStart,
      original: bounds,
      originalObject: ddObject,
      handle,
      turn:
        handle === "rotate"
          ? { pivot, startAngle: Math.atan2(pointerStart.y - pivot.y, pointerStart.x - pivot.x) }
          : undefined,
      // The camera's zoom is screen pixels per mm.
      thresholdMm: DRAG_THRESHOLD_PIXELS / camera.zoom,
      pastThreshold: false,
    };
    setDragging(true);
    if (handle === "move") setCursor(FILL_CURSOR, "move");
    else if (handle === "rotate") setCursor(ROTATE_HANDLE_OWNER, ROTATE_DRAG_CURSOR);
    else setCursor(HANDLE_CURSOR, handleCursor(handle, turnDegreesCounterclockwise(ddObject), camera));
  };

  const onCatchMove = (e: ThreeEvent<PointerEvent>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.point.x - d.pointerStart.x;
    const dy = e.point.y - d.pointerStart.y;
    // Nothing moves until the pointer has properly left where it was pressed;
    // after that the drag follows it exactly, from the press point.
    if (!d.pastThreshold) {
      if (Math.hypot(dx, dy) < d.thresholdMm) return;
      d.pastThreshold = true;
    }
    const s = useStore.getState();
    const obj = s.ddObjects[d.originalObject.id];
    if (!obj) return;
    const original = d.originalObject;

    let patch: Partial<DDObject> | undefined;
    if (d.handle === "move") {
      // Kept on the build plane by clamping the room the element takes in the
      // world (turned, for a turned element), then applied to its own bounds.
      const worldOriginal = getDDObjectWorldBounds(original) ?? d.original;
      const clamped = moveRect(worldOriginal, dx, dy, root);
      patch = applyDDObjectBounds(obj, {
        ...d.original,
        x: d.original.x + (clamped.x - worldOriginal.x),
        y: d.original.y + (clamped.y - worldOriginal.y),
      });
    } else if (d.handle === "rotate" && d.turn) {
      // How far the pointer has swung round the middle since the press, in
      // radians counterclockwise, as the element's clockwise degrees.
      const angle = Math.atan2(e.point.y - d.turn.pivot.y, e.point.x - d.turn.pivot.x);
      const swungDegrees = (-(angle - d.turn.startAngle) * 180) / Math.PI;
      const unsnapped = (original.rotation ?? 0) + swungDegrees;
      // Whole degrees, or every ROTATION_SNAP_DEGREES while Shift is held.
      const snapTo = e.nativeEvent.shiftKey ? ROTATION_SNAP_DEGREES : 1;
      const degrees = rotationWithinHalfTurn(Math.round(unsnapped / snapTo) * snapTo);
      patch = { rotation: storedRotation(degrees) };
      s.setRotateDragDegrees(degrees);
    } else if (d.handle !== "rotate") {
      // The pointer's movement in the element's own unturned frame, which is
      // the frame its bounds() are in.
      const radians = turnRadians(original);
      const movedInOwnFrame = turnPointAbout({ x: dx, y: dy }, { x: 0, y: 0 }, -radians);
      // A turned element's edges don't run along the build plane's, so it can't
      // be clamped to it; the check below refuses a frame that leaves it.
      const target = resizeRect(
        d.original,
        d.handle,
        movedInOwnFrame.x,
        movedInOwnFrame.y,
        radians === 0 ? root : undefined,
      );
      // Worked out from the element as the drag found it. The handle goes
      // along, so a type that keeps its proportions knows which edge is being
      // dragged (setBounds in object-types/base.ts).
      const resized = applyDDObjectBounds(original, target, d.handle);
      // Then moved so the far side stays still, when the element is turned.
      patch = resized && keepTurnedElementInPlace(original, resized);
    }
    // undefined = target too small/invalid; skip the frame, keep last valid.
    if (!patch) return;
    // Nor may the element leave the build plane. Clamping the target already
    // sees to that for a rectangle that isn't turned; a circle grows all round
    // from any handle, and a turned element can't be clamped, so the result is
    // checked too.
    const resultBounds = getDDObjectWorldBounds({ ...original, ...patch } as DDObject);
    if (resultBounds && !rectLiesWithin(resultBounds, root)) return;
    s.updateDDObject(obj.id, patch);
  };

  /** Starts a drag on one of the build plane's handles. */
  const beginPlaneDrag = (handle: ResizeHandleId, e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    planeDragRef.current = {
      pointerStart: pointAtCatchHeight(e),
      handle,
      thresholdMm: DRAG_THRESHOLD_PIXELS / camera.zoom,
      pastThreshold: false,
      requested: null,
    };
    setPlaneDragging(true);
    setCursor(PLANE_HANDLE_CURSOR, handleCursor(handle, 0, camera));
  };

  /**
   * A pointer move during a plane drag: outline the plane at the size it would
   * take, and hand that size to the mode hint bar. The outline is already
   * limited the way resizeBuildPlane will limit it — never through an element —
   * so what is shown is what letting go will give.
   */
  const onPlaneCatchMove = (e: ThreeEvent<PointerEvent>) => {
    const planeDrag = planeDragRef.current;
    if (!planeDrag) return;
    const dx = e.point.x - planeDrag.pointerStart.x;
    const dy = e.point.y - planeDrag.pointerStart.y;
    if (!planeDrag.pastThreshold) {
      if (Math.hypot(dx, dy) < planeDrag.thresholdMm) return;
      planeDrag.pastThreshold = true;
    }
    // No limits here: the plane may grow without end, and how far it may
    // shrink is allowedBuildPlaneRect's to say.
    const requested = resizeRect(root, planeDrag.handle, dx, dy);
    planeDrag.requested = requested;

    const s = useStore.getState();
    const children = childIds
      .map((childId) => s.ddObjects[childId])
      .filter((child): child is DDObject => !!child);
    const allowed = allowedBuildPlaneRect(requested, children);
    setPlanePreview(allowed);
    s.setBuildPlaneDragSize({ width: allowed.width, height: allowed.height });
  };

  const cx = selectedBounds ? selectedBounds.x + selectedBounds.width / 2 : 0;
  const cy = selectedBounds ? selectedBounds.y + selectedBounds.height / 2 : 0;

  return (
    <>
      {/* Click the plane, off any object, to deselect. Transparent (not
          invisible) so it still raycasts. Below the per-object pick planes. */}
      <mesh
        position={[root.x + root.width / 2, root.y + root.height / 2, BACKDROP_Z]}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          selectDDObject(null);
        }}
      >
        <planeGeometry args={[root.width, root.height]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* The build plane's own handles. Mid-drag they follow the outline, so
          the handle being dragged stays under the pointer. */}
      <ResizeHandleMeshes
        bounds={planePreview ?? root}
        z={PLANE_HANDLE_Z}
        renderOrder={PLANE_HANDLE_ORDER}
        color={PLANE_HANDLE_COLOR}
        onBeginDrag={beginPlaneDrag}
        onHoverCursor={(cursor) => {
          if (dragRef.current || planeDragRef.current) return;
          if (cursor === "") releaseCursor(PLANE_HANDLE_CURSOR);
          else setCursor(PLANE_HANDLE_CURSOR, cursor);
        }}
      />

      {/* The outline of the plane at the size a plane drag would give it. */}
      {planePreview && (
        <lineSegments
          geometry={unitEdges}
          position={[
            planePreview.x + planePreview.width / 2,
            planePreview.y + planePreview.height / 2,
            BORDER_Z,
          ]}
          scale={[planePreview.width, planePreview.height, 1]}
          renderOrder={BORDER_ORDER}
        >
          <lineBasicMaterial color={PLANE_PREVIEW_COLOR} transparent depthTest={false} />
        </lineSegments>
      )}

      {/* One pick plane per selectable child, to select it by clicking it. */}
      {childIds.map((id) => (
        <PickPlane
          key={id}
          ddObjectId={id}
          onSelectAndBeginMove={(ddObject, bounds, e) => {
            selectDDObject(ddObject.id);
            beginDrag("move", ddObject, bounds, e);
          }}
          onEnterDominoColoring={enterDominoColoring}
          // Either kind of drag: a build plane handle dragged across a wall's
          // face must not be blocked by it either.
          dragging={dragging || planeDragging}
          isDraggingNow={() => dragRef.current !== null || planeDragRef.current !== null}
          setCursor={setCursor}
          releaseCursor={releaseCursor}
        />
      ))}

      {selected && selectedBounds && (
        // Turned with the element, so the fill, the outline and every handle
        // stay on its turned corners and sides. Inside, everything is placed
        // in the element's own unturned coordinates, as its bounds() are.
        <group {...ddObjectTurnTransform(selected)}>
          {/* Light-gray fill = the selection highlight and the move hit area. */}
          <mesh
            position={[cx, cy, FILL_Z]}
            scale={[selectedBounds.width, selectedBounds.height, 1]}
            renderOrder={FILL_ORDER}
            onPointerDown={(e) => beginDrag("move", selected, selectedBounds, e)}
            onPointerOver={(e) => {
              // The fill lies over the selected element's own PickPlane, and R3F
              // hovers every mesh under the pointer, nearest first — so without
              // this the PickPlane's hand replaced the move cursor whenever the
              // pointer came back onto a selected element. Stopping it here
              // treats the PickPlane as not hovered while the fill is; the
              // pointerout R3F sends it then clears nothing, since releaseCursor
              // only clears a cursor its own mesh set.
              e.stopPropagation();
              if (!dragRef.current) setCursor(FILL_CURSOR, "move");
            }}
            onPointerOut={() => {
              if (!dragRef.current) releaseCursor(FILL_CURSOR);
            }}
          >
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial
              color="#bcd6ff"
              transparent
              opacity={0.2}
              depthTest={false}
              depthWrite={false}
            />
          </mesh>

          {/* Line border around the footprint. */}
          <lineSegments
            geometry={unitEdges}
            position={[cx, cy, BORDER_Z]}
            scale={[selectedBounds.width, selectedBounds.height, 1]}
            renderOrder={BORDER_ORDER}
          >
            <lineBasicMaterial color="#3246f9" transparent depthTest={false} />
          </lineSegments>

          {/* The corner and edge resize handles, as many as the element's
              type offers. */}
          <ResizeHandleMeshes
            bounds={selectedBounds}
            handles={getResizeHandles(selected)}
            z={HANDLE_Z}
            renderOrder={HANDLE_ORDER}
            color="#4283fb"
            turnDegrees={turnDegreesCounterclockwise(selected)}
            onBeginDrag={(handle, e) => beginDrag(handle, selected, selectedBounds, e)}
            onHoverCursor={(cursor) => {
              if (dragRef.current) return;
              if (cursor === "") releaseCursor(HANDLE_CURSOR);
              else setCursor(HANDLE_CURSOR, cursor);
            }}
          />

          {/* The rotate handle, above the top edge; it turns the element
              about its middle. */}
          <RotateHandleMesh
            bounds={selectedBounds}
            z={HANDLE_Z}
            renderOrder={HANDLE_ORDER}
            color="#4283fb"
            onBeginDrag={(e) => beginDrag("rotate", selected, selectedBounds, e)}
            onHoverCursor={(cursor) => {
              if (dragRef.current) return;
              if (cursor === "") releaseCursor(ROTATE_HANDLE_OWNER);
              else setCursor(ROTATE_HANDLE_OWNER, cursor);
            }}
          />
        </group>
      )}

      {/* Mounted only mid-drag, huge, so move/up never fall through a gap.
          Serves both kinds of drag; only one is ever under way. */}
      {(dragging || planeDragging) && (
        <mesh
          position={[root.x + root.width / 2, root.y + root.height / 2, CATCH_Z]}
          onPointerMove={(e) => {
            if (planeDragRef.current) onPlaneCatchMove(e);
            else onCatchMove(e);
          }}
          onPointerUp={() => {
            if (planeDragRef.current) endPlaneDrag(true);
            else endDrag(false);
          }}
        >
          <planeGeometry args={[CATCH_SIZE, CATCH_SIZE]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
    </>
  );
}

/**
 * Transparent click target over one selectable child's footprint. Its own store
 * subscription keeps re-selection cheap and follows the object as it moves.
 *
 * A press selects the element and starts moving it in the same gesture, so an
 * element can be dragged without first clicking it. The drag threshold is what
 * keeps a plain click from moving it.
 */
function PickPlane({
  ddObjectId,
  onSelectAndBeginMove,
  onEnterDominoColoring,
  dragging,
  isDraggingNow,
  setCursor,
  releaseCursor,
}: {
  ddObjectId: DDObjectId;
  onSelectAndBeginMove: (ddObject: DDObject, bounds: Bounds, e: ThreeEvent<PointerEvent>) => void;
  onEnterDominoColoring: (id: DDObjectId) => void;
  /** Whether a drag is under way, as of the last render. */
  dragging: boolean;
  /**
   * Whether a drag is under way at this very moment. `dragging` only catches
   * up once React has re-rendered, which can be too late for an event the
   * browser sends right after the press or release that changed it.
   */
  isDraggingNow: () => boolean;
  setCursor: (owner: CursorOwner | null, c: string) => void;
  releaseCursor: (owner: CursorOwner) => void;
}) {
  const ddObject = useStore((s) => s.ddObjects[ddObjectId] ?? null);
  if (!ddObject || !isDDObjectSelectable(ddObject)) return null;
  const b = getDDObjectBounds(ddObject);
  if (!b) return null;

  // An element standing up off the build plane (a heck wall's board, a fall
  // wall's stairs) is mostly seen above its footprint in a tilted view, so
  // clicking only the footprint would miss it. It gets a second pick plane,
  // lying over what is seen of it (getPickPlane: a heck wall's board, the
  // slope of a fall wall's stairs), which a click on its dominoes also
  // reaches, since the dominoes have no handlers of their own.
  const surface = coloringPlaneStandsOffBuildPlane(ddObject) ? getPickPlane(ddObject) : undefined;
  const surfacePlacement = surface ? surfaceTransform(surface) : undefined;

  // `raycast` is the method three.js calls to ask a mesh whether a ray hits
  // it. This one lets rays pass through the surface's plane while a drag is
  // under way (see the comment where the plane is drawn). It asks
  // isDraggingNow rather than reading `dragging`, because a double-click
  // arrives straight after the release that ended its drag, before React has
  // re-rendered with `dragging` false, and would otherwise pass through too.
  // A plain function, not an arrow, so three.js can hand it the mesh as `this`.
  const raycastUnlessDragging = function (
    this: Mesh,
    raycaster: Raycaster,
    intersects: Intersection[],
  ) {
    if (isDraggingNow()) return;
    Mesh.prototype.raycast.call(this, raycaster, intersects);
  };

  // The same handlers on both planes: a press on either selects the element and
  // starts moving it, and a double-click enters domino coloring.
  const pickHandlers = {
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      if (e.button !== 0) return;
      onSelectAndBeginMove(ddObject, b, e);
    },
    onDoubleClick: (e: ThreeEvent<MouseEvent>) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (isDominoColorable(ddObject)) onEnterDominoColoring(ddObjectId);
    },
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      // The build plane's handles lie under this where the element meets the
      // plane's edge, and R3F hovers them too. A press here moves the
      // element, so its hand must win; stopping the event keeps the handle's
      // resize cursor from replacing it.
      e.stopPropagation();
      if (!dragging) setCursor({ kind: "pick", id: ddObjectId }, "pointer");
    },
    onPointerOut: () => {
      if (!dragging) releaseCursor({ kind: "pick", id: ddObjectId });
    },
  };

  return (
    <>
      {/* The footprint, turned with the element (see ddObjectTurnTransform). */}
      <group {...ddObjectTurnTransform(ddObject)}>
        <mesh position={[b.x + b.width / 2, b.y + b.height / 2, PICK_Z]} {...pickHandlers}>
          <planeGeometry args={[b.width, b.height]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>

      {/* Rays pass through this plane while anything is being dragged. It
          stands up between the camera and the drag's catch plane, and R3F
          keeps stopping every pointer move at an object whose pointer-over
          handler stopped the event (as this one's does) for as long as the
          pointer stays over it, so the drag would freeze until the pointer
          left the wall. The footprint's plane needs no such care: it lies
          below the catch plane, which the ray therefore reaches first.

          It is switched off rather than unmounted, and that matters for a
          double-click: R3F hands a click or double-click only to an object
          that was under the pointer when the button went down, and forgets an
          object once it is unmounted. Every press starts a drag, so an
          unmounted plane would come back as a new mesh R3F never saw pressed,
          and the double-click would be ignored. So the mesh stays, and its
          ray test (raycastUnlessDragging) reports no hit while dragging. */}
      {surface && surfacePlacement && (
        // A <group> is a three.js node that applies its position and turn to
        // everything inside it; this one carries the surface's, so the plane
        // inside is laid out in the surface's own coordinates.
        <group position={surfacePlacement.position} quaternion={surfacePlacement.turn}>
          <mesh
            position={[surface.width / 2, surface.height / 2, 0]}
            raycast={raycastUnlessDragging}
            {...pickHandlers}
          >
            <planeGeometry args={[surface.width, surface.height]} />
            {/* Both sides: three.js's ray test skips the back of a one-sided
                plane, and the wall must be clickable from behind too. */}
            <meshBasicMaterial transparent opacity={0} depthWrite={false} side={DoubleSide} />
          </mesh>
        </group>
      )}
    </>
  );
}