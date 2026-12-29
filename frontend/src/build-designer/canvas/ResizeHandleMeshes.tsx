import { useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Vector3, type Camera, type Mesh } from "three";

import type { Bounds } from "@/types";
import { RESIZE_HANDLES, cursorFor, handlePos, type ResizeHandleId } from "./resizeHandles";

/** How wide a resize handle is on screen, in pixels, whatever the zoom or the size of what it resizes. */
export const HANDLE_SCREEN_PIXELS = 10;

/**
 * How far the view is turned on the build plane, in degrees counterclockwise:
 * 0 while +Y is up on screen, as when the build is first shown. Read from which
 * way is up on screen (the camera's own y), seen from above.
 */
function viewTurnDegrees(camera: Camera): number {
  const screenUp = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  return (Math.atan2(screenUp.y, screenUp.x) * 180) / Math.PI - 90;
}

/**
 * The cursor for a handle on a rectangle turned by `turnDegrees`
 * counterclockwise, as it points on screen: the rectangle's turn less the
 * view's. In domino coloring the view turns to line a turned element up with
 * the screen, so its handles' cursors come out as an unturned one's.
 */
export function handleCursor(handle: ResizeHandleId, turnDegrees: number, camera: Camera): string {
  return cursorFor(handle, turnDegrees - viewTurnDegrees(camera));
}

interface ResizeHandleMeshesProps {
  /** The rectangle whose corners and edges get a handle, in the coordinates of the enclosing scene node. */
  bounds: Bounds;
  /** Which handles to draw; all eight when left out. */
  handles?: readonly ResizeHandleId[];
  /** Height above the build plane; only orders these against the caller's other overlay pieces. */
  z: number;
  /**
   * Draw order. The handles are drawn with depthTest off (they ignore what is
   * in front of them), so this, not z, is what puts them on top of the
   * dominoes; a higher number draws later.
   */
  renderOrder: number;
  color: string;
  /**
   * How far the enclosing scene node turns the rectangle, in degrees
   * counterclockwise, so each handle's cursor can point the way it really does.
   * Left out for a rectangle that isn't turned.
   */
  turnDegrees?: number;
  /** A press on one handle. The caller decides what dragging it does. */
  onBeginDrag: (handle: ResizeHandleId, event: ThreeEvent<PointerEvent>) => void;
  /**
   * The cursor to show while hovering a handle, or "" when the pointer leaves
   * one. A caller that keeps cursors for meshes behind the handles must, on
   * those meshes' pointerout, clear only a cursor they set — see onPointerOver
   * below.
   */
  onHoverCursor: (cursor: string) => void;
}

/**
 * The eight square resize handles around a rectangle, a fixed number of screen
 * pixels across however far the view is zoomed and however small the rectangle
 * is. Shared by SelectionTool (an element, and the build plane), domino
 * coloring's FieldResizeTool, and the picture's Resize and Move
 * (ImageTransformTool). Where each handle goes, and what dragging one does to a
 * rectangle, is resizeHandles.ts; this file only draws them.
 *
 * Sized in millimetres, as they once were, a handle shrank with what it
 * resized and with the zoom, until on a field of a few rows it was too small to
 * grab.
 *
 * The camera is orthographic, and its `zoom` is the number of screen pixels one
 * millimetre covers, so a handle `HANDLE_SCREEN_PIXELS / zoom` millimetres wide
 * always comes out the same size on screen. The size is set again before every
 * frame drawn (`useFrame`), rather than through React, because zooming changes
 * the camera without changing anything React watches. The canvas only redraws
 * when asked, and the zoom controls ask on every change, so that is exactly
 * when the size needs updating.
 */
export default function ResizeHandleMeshes({
  bounds,
  handles = RESIZE_HANDLES,
  z,
  renderOrder,
  color,
  turnDegrees = 0,
  onBeginDrag,
  onHoverCursor,
}: ResizeHandleMeshesProps) {
  const camera = useThree((s) => s.camera);
  // One mesh per handle drawn, in `handles` order, so the frame callback can
  // resize them without a React render.
  const handleMeshes = useRef<(Mesh | null)[]>([]);

  const handleWorldSize = () => HANDLE_SCREEN_PIXELS / camera.zoom;

  useFrame(() => {
    const size = handleWorldSize();
    // Rescale every handle drawn to the current zoom. The list can be longer
    // than `handles` after a switch to an element with fewer; those slots
    // hold null, since React calls a removed mesh's ref with null.
    for (const mesh of handleMeshes.current) mesh?.scale.set(size, size, 1);
  });

  // Also worked out here, so the very first frame is already the right size.
  const initialSize = handleWorldSize();

  return (
    <>
      {/* One square per corner and edge asked for. */}
      {handles.map((handleId, handleIndex) => {
        const [handleX, handleY] = handlePos(bounds, handleId);
        return (
          <mesh
            key={handleId}
            ref={(mesh) => {
              handleMeshes.current[handleIndex] = mesh;
            }}
            position={[handleX, handleY, z]}
            scale={[initialSize, initialSize, 1]}
            renderOrder={renderOrder}
            onPointerDown={(e) => onBeginDrag(handleId, e)}
            onPointerOver={(e) => {
              // R3F tells every mesh under the pointer that it is hovered, not
              // just the nearest, and a handle straddles the edge of what it
              // resizes. Without this, crossing that edge while on the handle
              // let the mesh underneath (an element's click target) put up its
              // own cursor over the handle's. Stopping the event here means the
              // meshes behind are treated as not hovered for as long as the
              // handle is — R3F sends them a pointerout, which is why callers
              // must only clear a cursor they set themselves.
              e.stopPropagation();
              onHoverCursor(handleCursor(handleId, turnDegrees, camera));
            }}
            onPointerOut={() => onHoverCursor("")}
          >
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial color={color} depthTest={false} depthWrite={false} />
          </mesh>
        );
      })}
    </>
  );
}
