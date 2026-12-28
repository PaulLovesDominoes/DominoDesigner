import type { DominoSize } from "../../form-factors/base";
import type { DominoExpansion } from "../object-types/base";
import { getDominoExpansion, getDominoOrientation, getDominoSize } from "../object-types/registry";
import type { DDObject } from "../object-types/registry";
import { ORIENTATION, orientedDominoSize, type DominoOrientation } from "./object-model";

/**
 * How far a domino's footprint reaches from its center on each side, in mm. Per
 * side rather than per axis, because the room an element gives its dominoes
 * (`DominoExpansion`) is per side.
 */
export interface DominoHalfExtents {
  left: number;
  right: number;
  down: number;
  up: number;
}

/**
 * Half a domino's own footprint on its surface, plus `room` on each side.
 * Left and right run along the domino's direction, down and up across it. Which
 * of the domino's measurements those are depends on how it sits
 * (orientedDominoSize): a standing domino — every field's — has its thickness
 * along and its width across, matching the field's pitchX/pitchY; a flat one
 * has its length along and its width across.
 */
export const halfExtentsOf = (
  size: DominoSize,
  room: DominoExpansion | undefined,
  orientation: DominoOrientation = ORIENTATION.STANDING,
): DominoHalfExtents => {
  const { along, across } = orientedDominoSize(size, orientation);
  return {
    left: along / 2 + (room?.x0 ?? 0),
    right: along / 2 + (room?.x1 ?? 0),
    down: across / 2 + (room?.y0 ?? 0),
    up: across / 2 + (room?.y1 ?? 0),
  };
};

/**
 * How much build plane a domino owns, as a half-extent on each side of its
 * center.
 *
 * The element type answers this for itself through `dominoExpansion` — the same
 * member the Expand toggle uses. For a field it is half the spacing on each
 * side, which makes a domino's share exactly one pitch, so the shares tile the
 * grid with no gaps and no overlap.
 *
 * Note this is the raw registry accessor, not the Expand toggle's room
 * (dominoes/expansion.ts), which is nothing unless the user has Expand switched
 * on: what a mapping run samples off a picture, and how big a domino is drawn on
 * a printed build plan, must not depend on a view toggle.
 *
 * Those two read dominoes/faces.ts's dominoFootprintFaces, which for every
 * element today gives each domino exactly this reach. The tests use this as the
 * expected answer.
 */
export function dominoFootprintHalfExtents(ddObject: DDObject): DominoHalfExtents {
  return halfExtentsOf(
    getDominoSize(ddObject),
    getDominoExpansion(ddObject),
    getDominoOrientation(ddObject),
  );
}
