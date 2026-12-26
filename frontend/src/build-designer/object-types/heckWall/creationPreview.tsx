import { CREATION_PREVIEW_COLOR, CREATION_PREVIEW_OPACITY } from "../creationDrag";
import type { DDObjectCreationPreviewProps } from "../base";
import { drawnHeckWallFootprint } from "./object-model";

/**
 * What a heck wall's creation drag shows: the footprint the wall will cover,
 * as a see-through panel on the build plane. Only the drag's width is the
 * user's; the depth is a default wall's, so the panel shows from the start how
 * far back the wall will reach.
 */
export default function HeckWallCreationPreview({ drag, planeBounds, z }: DDObjectCreationPreviewProps) {
  const footprint = drawnHeckWallFootprint(drag, planeBounds);
  // No width yet (the press itself) draws nothing.
  if (footprint.width <= 0) return null;
  return (
    <mesh position={[footprint.x + footprint.width / 2, footprint.y + footprint.height / 2, z]}>
      <planeGeometry args={[footprint.width, footprint.height]} />
      <meshBasicMaterial
        color={CREATION_PREVIEW_COLOR}
        transparent
        opacity={CREATION_PREVIEW_OPACITY}
        depthWrite={false}
      />
    </mesh>
  );
}
