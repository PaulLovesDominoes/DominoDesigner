import { useEffect, useMemo, useRef, useState } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { useShallow } from "zustand/shallow";
import { EdgesGeometry, PlaneGeometry } from "three";

import { useStore } from "@/store";
import {
  applyDDObjectBounds,
  ddObjectTurnTransform,
  getDDObjectBounds,
  getDDObjectWorldBounds,
  keepTurnedElementInPlace,
  type DDObject,
} from "@/build-designer/object-types/registry";
import {
  boundsMiddle,
  turnDegreesCounterclockwise,
  turnPointAbout,
  turnRadians,
} from "@/build-designer/object-types/turnOnPlane";
import type { Bounds } from "@/types";
import { rectLiesWithin, resizeRect, type ResizeHandleId } from "@/build-designer/canvas/resizeHandles";
import ResizeHandleMeshes, { handleCursor } from "@/build-designer/canvas/ResizeHandleMeshes";

// Heights above the build plane, which only order these pieces among
// themselves: R3F hands a press to the mesh nearest the camera first. What is
// drawn on top is decided by the render orders below, since these pieces draw
// with depthTest off (they ignore what is in front of them) and so float over
// the standing dominoes. The dismiss plane sits lowest, so a press on a handle
// reaches the handle first, and the handle stops it going further.
const DISMISS_Z = 0.5;
const BORDER_Z = 1.01;
const HANDLE_Z = 1.5;
const CATCH_Z = 2;

// Higher draws later, so on top. Above the picture and the mode outline.
const BORDER_ORDER = 41;
const HANDLE_ORDER = 42;

const BORDER_COLOR = "#3246f9";
const HANDLE_COLOR = "#4283fb";

// The huge transparent plane mounted only while dragging, so that pointer
// moves and the release keep arriving after the pointer leaves the small
// handle it grabbed. The same role SelectionTool's catch plane plays.
const CATCH_SIZE = 1_000_000;

/**
 * How far, in screen pixels, the pointer must travel before a press becomes a
 * drag, so a click on a handle never resizes by a fraction of a millimetre.
 * The same threshold SelectionTool uses.
 */
const DRAG_THRESHOLD_PIXELS = 4;

interface ResizeDragState {
  pointerStart: { x: number; y: number };
  handle: ResizeHandleId;
  /** The element's footprint when the drag began. */
  originalBounds: Bounds;
  /** The whole element when the drag began, for Escape to put back. */
  originalDDObject: DDObject;
  /** DRAG_THRESHOLD_PIXELS in build-plane mm, at the zoom the drag began at. */
  thresholdMm: number;
  /** Whether the pointer has gone past the threshold yet; nothing changes until it has. */
  pastThreshold: boolean;
}

/**
 * Resize Field: the eight resize handles round the element being colored, for
 * as long as the sub-mode is on (store.ts's fieldResizeSession). Lives inside
 * the <Canvas>, and arms itself like every other canvas tool.
 *
 * A drag resizes the element live, exactly as SelectionTool's does — the
 * handle's rectangle through the type's own setBounds, written with
 * updateDDObject on every move — and records one undo step on release. Like
 * SelectionTool it names no element type: it works for any type with a
 * footprint. The colors survive a resize through color memory, as they do for
 * any resize.
 *
 * Escape during a drag puts the element back as the drag found it. Escape
 * otherwise, or a left click outside the element, ends Resize Field.
 *
 * DominoColoringTool takes its own catch plane down while this is on, so a
 * press reaches these handles and nothing else.
 */
export default function FieldResizeTool() {
  const resizing = useStore((s) => s.fieldResizeSession !== null);
  const dominoColoringId = useStore((s) => s.dominoColoringId);
  // useShallow: getDDObjectBounds makes a new object on every call, which as a
  // plain selector would re-render forever (see SelectionTool).
  const fieldBounds = useStore(
    useShallow((s) => {
      const field = s.dominoColoringId ? s.ddObjects[s.dominoColoringId] : undefined;
      return field ? getDDObjectBounds(field) : undefined;
    }),
  );
  const rootBounds = useStore(useShallow((s) => getDDObjectBounds(s.ddObjects[s.rootId])));
  // The element itself, for its turn: the store's own reference, so no useShallow.
  const fieldDDObject = useStore((s) => (s.dominoColoringId ? s.ddObjects[s.dominoColoringId] : undefined));

  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);

  // dragRef is what every handler reads (so none sees a stale value);
  // `dragging` exists only to mount the catch plane and repaint.
  const dragRef = useRef<ResizeDragState | null>(null);
  const [dragging, setDragging] = useState(false);

  // A unit square's edges, scaled to the element's footprint, for its border.
  const unitEdges = useMemo(() => new EdgesGeometry(new PlaneGeometry(1, 1)), []);
  useEffect(() => () => unitEdges.dispose(), [unitEdges]);

  const armed = resizing && !!dominoColoringId && !!fieldBounds && !!rootBounds && !!fieldDDObject;

  const setCursor = (cursor: string) => {
    gl.domElement.style.cursor = cursor;
  };

  /**
   * Ends a drag. `restore` (Escape) puts the whole element back as the drag
   * found it — the dominoes' counts may have changed along the way, so putting
   * back only the footprint would leave them inconsistent. Otherwise the drag's
   * live updates already left the new size in place, and this records it as one
   * undo step (recordTransform records nothing when nothing changed).
   */
  const endDrag = (restore: boolean) => {
    const drag = dragRef.current;
    if (drag) {
      const s = useStore.getState();
      if (restore) {
        s.updateDDObject(drag.originalDDObject.id, drag.originalDDObject);
      } else {
        const current = s.ddObjects[drag.originalDDObject.id];
        if (current) s.recordTransform(drag.originalDDObject, current);
      }
    }
    dragRef.current = null;
    setDragging(false);
    setCursor("");
    invalidate();
  };

  // Escape: back out of a drag, or, with none under way, end Resize Field.
  useEffect(() => {
    if (!armed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (dragRef.current) endDrag(true);
      else useStore.getState().finishFieldResize();
    };
    window.addEventListener("keydown", onKeyDown);
    // Runs when the tool disarms. A drag still under way then (nothing on
    // screen can end the mode mid-drag, but a load can) is
    // finished rather than stranded, and the cursor a hovered handle set is
    // given back: a handle removed from under the pointer never gets the
    // pointerout that would otherwise clear it.
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (dragRef.current) endDrag(false);
      else setCursor("");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armed]);

  if (!armed) return null;
  const field = fieldBounds!;
  const plane = rootBounds!;
  const turnDegrees = turnDegreesCounterclockwise(fieldDDObject!);

  const beginDrag = (handle: ResizeHandleId, e: ThreeEvent<PointerEvent>) => {
    // Left button only, so a right-drag still pans the view.
    if (e.button !== 0) return;
    e.stopPropagation();
    const ddObject = useStore.getState().ddObjects[dominoColoringId!];
    if (!ddObject) return;
    dragRef.current = {
      pointerStart: { x: e.point.x, y: e.point.y },
      handle,
      originalBounds: field,
      originalDDObject: ddObject,
      // The camera's zoom is screen pixels per mm.
      thresholdMm: DRAG_THRESHOLD_PIXELS / camera.zoom,
      pastThreshold: false,
    };
    setDragging(true);
    setCursor(handleCursor(handle, turnDegrees, camera));
  };

  const onCatchMove = (e: ThreeEvent<PointerEvent>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.point.x - drag.pointerStart.x;
    const dy = e.point.y - drag.pointerStart.y;
    // Nothing moves until the pointer has properly left where it was pressed.
    if (!drag.pastThreshold) {
      if (Math.hypot(dx, dy) < drag.thresholdMm) return;
      drag.pastThreshold = true;
    }
    const s = useStore.getState();
    const current = s.ddObjects[drag.originalDDObject.id];
    if (!current) return;
    const original = drag.originalDDObject;
    // The same steps as a resize in SelectionTool's onCatchMove: the pointer's
    // movement in the element's own unturned frame; clamped to the build plane
    // only when not turned, since a turned element's edges don't run along it.
    const radians = turnRadians(original);
    const movedInOwnFrame = turnPointAbout({ x: dx, y: dy }, { x: 0, y: 0 }, -radians);
    const target = resizeRect(
      drag.originalBounds,
      drag.handle,
      movedInOwnFrame.x,
      movedInOwnFrame.y,
      radians === 0 ? plane : undefined,
    );
    // Worked out from the element as the drag found it. The handle goes along
    // so a circle knows which edge is being dragged.
    const resized = applyDDObjectBounds(original, target, drag.handle);
    // undefined: the type refuses that size (too small to hold a domino). Skip
    // this move and keep the last size it accepted.
    if (!resized) return;
    // Moved so the far side stays still, when the element is turned.
    const patch = keepTurnedElementInPlace(original, resized);
    // Nor may the element leave the build plane, which a circle growing all
    // round, or a turned element, could.
    const resultBounds = getDDObjectWorldBounds({ ...original, ...patch } as DDObject);
    if (resultBounds && !rectLiesWithin(resultBounds, plane)) return;
    s.updateDDObject(current.id, patch);
  };

  /**
   * A left press anywhere outside the element ends Resize Field, as Escape
   * does. A press inside it does nothing, so a near miss on a handle doesn't
   * end the mode. A press on a handle never gets here: beginDrag stops it.
   */
  const onDismissPress = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    // A drag whose release was lost outside the canvas is still under way; the
    // catch plane above will finish it on the next release.
    if (dragRef.current) return;
    // The press in the element's own unturned frame, the one its bounds are in.
    const press = turnPointAbout(e.point, boundsMiddle(field), -turnRadians(fieldDDObject!));
    const pressInsideField =
      press.x >= field.x &&
      press.x <= field.x + field.width &&
      press.y >= field.y &&
      press.y <= field.y + field.height;
    if (!pressInsideField) useStore.getState().finishFieldResize();
  };

  return (
    <>
      {/* Huge and invisible, under everything else here, so a press anywhere
          on the canvas reaches it. Safe to mount because DominoColoringTool
          takes its own catch plane down while Resize Field is on. */}
      <mesh
        position={[plane.x + plane.width / 2, plane.y + plane.height / 2, DISMISS_Z]}
        onPointerDown={onDismissPress}
      >
        <planeGeometry args={[CATCH_SIZE, CATCH_SIZE]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Turned with the element, so the border and the handles stay on its
          turned corners and sides; inside, they are placed in its own
          unturned coordinates, as its bounds are. */}
      <group {...ddObjectTurnTransform(fieldDDObject!)}>
        {/* The element's boundary rectangle, which the handles sit on. It can
            lie up to one domino spacing outside the dominoes themselves: that
            gap is the room the next row will appear in. */}
        <lineSegments
          geometry={unitEdges}
          position={[field.x + field.width / 2, field.y + field.height / 2, BORDER_Z]}
          scale={[field.width, field.height, 1]}
          renderOrder={BORDER_ORDER}
        >
          <lineBasicMaterial color={BORDER_COLOR} transparent depthTest={false} />
        </lineSegments>

        <ResizeHandleMeshes
          bounds={field}
          z={HANDLE_Z}
          renderOrder={HANDLE_ORDER}
          color={HANDLE_COLOR}
          turnDegrees={turnDegrees}
          onBeginDrag={beginDrag}
          onHoverCursor={(cursor) => {
            // Mid-drag the cursor belongs to the drag, whichever handle the
            // pointer happens to pass over.
            if (!dragRef.current) setCursor(cursor);
          }}
        />
      </group>

      {/* Mounted only mid-drag, huge, so a move or the release never falls
          through a gap. */}
      {dragging && (
        <mesh
          position={[plane.x + plane.width / 2, plane.y + plane.height / 2, CATCH_Z]}
          onPointerMove={onCatchMove}
          onPointerUp={() => endDrag(false)}
        >
          <planeGeometry args={[CATCH_SIZE, CATCH_SIZE]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
    </>
  );
}
