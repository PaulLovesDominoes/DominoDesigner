import type { DominoFaces } from "../../dominoes/faces";
import type { DominoBrushDefinition } from "./base";

/**
 * Every domino whose face's center is under the nib, with the nib centered on
 * `centerX`/`centerY` — mm on the coloring plane, the space the faces
 * (dominoes/faces.ts) are in.
 *
 * Ascending, and that matters: DominoColoringTool compares this against the previous
 * frame's list element by element to skip a redraw when the nib swept nothing
 * new.
 *
 * Deliberately a second copy of shape-select/dispatcher.ts's `indicesInShape`
 * loop rather than a shared generic. The two registries erase different
 * definition types and their `contains` signatures differ (a brush takes a size,
 * a shape takes its gesture state), so sharing would cost more machinery than
 * the eight lines it saves.
 */
export function indicesUnderBrush(
  definition: DominoBrushDefinition,
  sizeMm: number,
  centerX: number,
  centerY: number,
  faces: DominoFaces,
): number[] {
  const result: number[] = [];
  for (let i = 0; i < faces.count; i++) {
    const dx = faces.centers[2 * i] - centerX;
    const dy = faces.centers[2 * i + 1] - centerY;
    if (definition.contains(sizeMm, dx, dy)) result.push(i);
  }
  return result;
}