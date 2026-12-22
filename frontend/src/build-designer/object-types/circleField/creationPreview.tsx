import type { DDObjectCreationPreviewProps } from "../base";
import { CREATION_PREVIEW_COLOR, CREATION_PREVIEW_OPACITY } from "../creationDrag";
import { drawnCircleRadius } from "./object-model";

/** How many straight sides the preview circle is drawn with: enough to look round at any size. */
const PREVIEW_CIRCLE_SEGMENTS = 96;

/**
 * The circle being drawn while a circle field is dragged out: centered on the
 * press, out to the pointer, and kept on the build plane exactly as the
 * creation will keep it (drawnCircleRadius). Reached only through
 * circleFieldDefinition.createByDrag.
 */
export default function CircleFieldCreationPreview({ drag, planeBounds, z }: DDObjectCreationPreviewProps) {
  const radius = drawnCircleRadius(drag, planeBounds);
  // Nothing to draw until the pointer has moved off the press.
  if (radius <= 0) return null;
  // A circle of radius 1 scaled up, rather than a circle of the radius itself:
  // changing a geometry's arguments makes R3F build a new one, which would
  // happen on every pointer move.
  return (
    <mesh position={[drag.start.x, drag.start.y, z]} scale={[radius, radius, 1]}>
      <circleGeometry args={[1, PREVIEW_CIRCLE_SEGMENTS]} />
      <meshBasicMaterial
        color={CREATION_PREVIEW_COLOR}
        transparent
        opacity={CREATION_PREVIEW_OPACITY}
        depthWrite={false}
      />
    </mesh>
  );
}
