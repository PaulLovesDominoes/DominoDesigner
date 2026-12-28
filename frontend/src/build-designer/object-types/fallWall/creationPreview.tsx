import { useStore } from "../../../store";
import { startingFormFactor } from "../../../domino-inventory/object-model";
import { CREATION_PREVIEW_COLOR, CREATION_PREVIEW_OPACITY } from "../creationDrag";
import type { DDObjectCreationPreviewProps } from "../base";
import { drawnFallWall, fallWallBounds, type FallWallDDObject } from "./object-model";

/**
 * What a fall wall's creation drag shows: one see-through panel on the build
 * plane for each wall the drag will make, so it can be seen snapping to whole
 * walls as the drag widens. The depth is a default wall's, so the panels show
 * from the start how far back the walls will reach.
 *
 * It reads the domino size the creation will use from the store, as the
 * placement tool does, so the preview and the wall it makes agree.
 */
export default function FallWallCreationPreview({ drag, planeBounds, z }: DDObjectCreationPreviewProps) {
  const newElementFormFactor = useStore((s) => s.newElementFormFactor);
  const inventoryEntries = useStore((s) => s.inventoryEntries);
  const formFactor = startingFormFactor(newElementFormFactor, inventoryEntries);
  const drawn = drawnFallWall(drag, planeBounds, formFactor);
  // Nothing fits on the plane: nothing to show.
  if (!drawn) return null;
  // The panels cover the whole footprint's depth, from the floor row to the
  // back of the walls, and are split across at the walls' joins.
  const footprint = fallWallBounds(drawn as FallWallDDObject);
  const wallsWide = drawn.wallsWide ?? 1;
  const wallWidth = drawn.wallWidth ?? 0;
  const wallsLeft = drawn.position?.x ?? footprint.x;
  const panels: { left: number; width: number }[] = [];
  // Each wall, left to right; the end panels reach out to any dominoes hanging
  // past the end walls.
  for (let wall = 0; wall < wallsWide; wall++) {
    const left = wall === 0 ? footprint.x : wallsLeft + wall * wallWidth;
    const right =
      wall === wallsWide - 1 ? footprint.x + footprint.width : wallsLeft + (wall + 1) * wallWidth;
    panels.push({ left, width: right - left });
  }
  return (
    <>
      {panels.map((panel, wall) => (
        <mesh
          key={wall}
          position={[panel.left + panel.width / 2, footprint.y + footprint.height / 2, z]}
        >
          {/* A little narrower than the wall, so the joins show as gaps. */}
          <planeGeometry args={[Math.max(0, panel.width - PANEL_GAP_MM), footprint.height]} />
          <meshBasicMaterial
            color={CREATION_PREVIEW_COLOR}
            transparent
            opacity={CREATION_PREVIEW_OPACITY}
            depthWrite={false}
          />
        </mesh>
      ))}
    </>
  );
}

/** The gap left between neighbouring walls' panels, so the joins can be seen (mm). */
const PANEL_GAP_MM = 4;
