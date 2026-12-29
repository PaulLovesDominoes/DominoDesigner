import { useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import type { Group } from "three";

import type { Bounds } from "@/types";

/** How long the stem from the top edge to the handle is on screen, in pixels. */
const STEM_SCREEN_PIXELS = 28;
/** How thick the stem is on screen, in pixels. */
const STEM_WIDTH_SCREEN_PIXELS = 2;
/** The round handle's radius on screen, in pixels. */
const HANDLE_RADIUS_SCREEN_PIXELS = 7;
/** How many straight sides the round handle is drawn with; enough to look round. */
const HANDLE_CIRCLE_SEGMENTS = 24;

/** The cursor over the rotate handle, before it is pressed. */
export const ROTATE_HANDLE_CURSOR = "grab";
/** The cursor while the rotate handle is being dragged. */
export const ROTATE_DRAG_CURSOR = "grabbing";

interface RotateHandleMeshProps {
  /** The rectangle the handle stands above, in the coordinates of the enclosing scene node. */
  bounds: Bounds;
  /** Height above the build plane; only orders this against the caller's other overlay pieces. */
  z: number;
  /** Draw order; drawn with depthTest off, so this is what puts it on top. */
  renderOrder: number;
  color: string;
  /** A press on the handle. The caller decides what dragging it does. */
  onBeginDrag: (event: ThreeEvent<PointerEvent>) => void;
  /** The cursor to show while hovering the handle, or "" when the pointer leaves it. */
  onHoverCursor: (cursor: string) => void;
}

/**
 * The rotate handle: a round handle on a short stem, standing out from the
 * middle of a rectangle's top edge. Drawn inside the selected element's turn
 * group, so it turns with the element and stays above its top edge.
 *
 * Like the resize handles (ResizeHandleMeshes.tsx), it is the same size on
 * screen at any zoom. Everything is drawn inside one <group> whose scale is set
 * to one screen pixel in mm before every frame, so the stem and the handle can
 * be measured in pixels. The camera's `zoom` is screen pixels per mm.
 */
export default function RotateHandleMesh({
  bounds,
  z,
  renderOrder,
  color,
  onBeginDrag,
  onHoverCursor,
}: RotateHandleMeshProps) {
  const camera = useThree((s) => s.camera);
  const groupRef = useRef<Group>(null);

  // One screen pixel in mm, set again before every frame drawn, since zooming
  // changes the camera without changing anything React watches.
  useFrame(() => {
    const pixel = 1 / camera.zoom;
    groupRef.current?.scale.set(pixel, pixel, 1);
  });
  // Also worked out here, so the very first frame is already the right size.
  const initialPixel = 1 / camera.zoom;

  return (
    <group
      ref={groupRef}
      position={[bounds.x + bounds.width / 2, bounds.y + bounds.height, z]}
      scale={[initialPixel, initialPixel, 1]}
    >
      {/* The stem, from the top edge up to the handle. It has no handlers, so
          a press on its foot still reaches the resize handle there. */}
      <mesh
        position={[0, STEM_SCREEN_PIXELS / 2, 0]}
        scale={[STEM_WIDTH_SCREEN_PIXELS, STEM_SCREEN_PIXELS, 1]}
        renderOrder={renderOrder}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color={color} depthTest={false} depthWrite={false} />
      </mesh>

      {/* The round handle at the end of the stem. */}
      <mesh
        position={[0, STEM_SCREEN_PIXELS + HANDLE_RADIUS_SCREEN_PIXELS, 0]}
        renderOrder={renderOrder}
        onPointerDown={onBeginDrag}
        onPointerOver={(e) => {
          // As on a resize handle: stop the meshes behind it putting up their
          // own cursor over this one's.
          e.stopPropagation();
          onHoverCursor(ROTATE_HANDLE_CURSOR);
        }}
        onPointerOut={() => onHoverCursor("")}
      >
        <circleGeometry args={[HANDLE_RADIUS_SCREEN_PIXELS, HANDLE_CIRCLE_SEGMENTS]} />
        <meshBasicMaterial color={color} depthTest={false} depthWrite={false} />
      </mesh>
    </group>
  );
}
