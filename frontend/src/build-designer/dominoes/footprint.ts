import type { DominoSize } from "../../form-factors/base";
import type { DominoExpansion } from "../object-types/base";
import { getDominoExpansion, getDominoSize } from "../object-types/registry";
import type { DDObject } from "../object-types/registry";

/**
 * How far a domino's footprint reaches from its centre on each side, in mm. Per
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
 * Half a domino's own footprint, plus `room` on each side. The pairing is easy
 * to get backwards: a domino's `thickness` runs along X and its `width` along Y,
 * matching the field's pitchX/pitchY.
 */
export const halfExtentsOf = (
  size: DominoSize,
  room: DominoExpansion | undefined,
): DominoHalfExtents => ({
  left: size.thickness / 2 + (room?.x0 ?? 0),
  right: size.thickness / 2 + (room?.x1 ?? 0),
  down: size.width / 2 + (room?.y0 ?? 0),
  up: size.width / 2 + (room?.y1 ?? 0),
});

/**
 * How much build plane a domino owns, as a half-extent on each side of its
 * centre.
 *
 * The element type answers this for itself through `dominoExpansion` — the same
 * member the Expand toggle uses. For a field it is half the spacing on each
 * side, which makes a domino's share exactly one pitch, so the shares tile the
 * grid with no gaps and no overlap.
 *
 * Note this is the raw registry accessor and NOT dominoes/expansion.ts's
 * resolveDominoHalfExtents, which deliberately adds no room unless the user has
 * Expand switched on. Neither of the things that read this — what a mapping run
 * samples off a picture, and how big a domino is drawn on a printed build plan —
 * may depend on a view toggle.
 */
export function dominoFootprintHalfExtents(ddObject: DDObject): DominoHalfExtents {
  return halfExtentsOf(getDominoSize(ddObject), getDominoExpansion(ddObject));
}
