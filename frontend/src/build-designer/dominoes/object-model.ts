/**
 * Generic per-domino data, shared by every element type that owns dominoes
 * (fields today; walls, towers, lines later). Deliberately knows nothing about
 * grids or fields — it only stores dominoes and lets the parent element decide
 * how they are arranged.
 *
 * Stored as a Structure of Arrays (one flat typed array per attribute) because
 * that is what an InstancedMesh consumes and because tens of thousands of
 * dominoes must cost no per-object allocation. See dominoes/store.ts for the
 * mutation discipline.
 */

import { footprintBounds, type SideHalfExtents } from "../../utils/orientedRect";

/**
 * How a domino sits. 0 = standing (upright, length runs +Z), 1 = sideways,
 * 2 = flat (lying on a broad face). Sideways and flat are unused this version —
 * every generated domino is STANDING — but the column exists so parent elements
 * can set them later without a data migration.
 */
export const ORIENTATION = { STANDING: 0, SIDEWAYS: 1, FLAT: 2 } as const;

/**
 * Per-domino columns for one parent element. Buffers are mutated in place; the
 * store bumps a version counter to signal consumers. Domino indices are stable
 * for the element's life — nothing ever compacts or swap-removes a buffer — which
 * is what the operation/undo stack leans on when it names "domino 4812".
 */
export interface DominoData {
  /** allocated domino slots */
  capacity: number;
  /** dominoes in use */
  count: number;
  /**
   * stride 3: x,y,z per domino, parent-relative mm. z is unused this version
   * (always 0); it is kept for later element types that stack into +Z.
   */
  positions: Float32Array;
  /** ORIENTATION per domino */
  orientations: Uint8Array;
  /**
   * stride 2: the direction each domino faces on the build plane, as a unit
   * vector (x, y) along its thickness, which is the way a standing domino
   * falls. (1, 0) is a domino that hasn't been turned: thickness along X, width
   * along Y. Kept as a vector rather than an angle so drawing and hit-testing
   * need no cos or sin per domino; utils/orientedRect.ts does the geometry.
   */
  directions: Float32Array;
  /**
   * A domino's assigned color, as the *inventoryNumber* of a domino-inventory
   * entry (InventoryEntry.inventoryNumber) — a live reference, not a baked-in RGB
   * copy, so editing an inventory color's RGB or deleting it is immediately
   * reflected wherever it's painted (see colorLookupStore.ts, which
   * resolves this to actual pixels at draw time). 0 is a sentinel meaning
   * "unpainted" (rendered as DEFAULT_DOMINO_COLOR) — never a real id, since
   * inventory ids start at 1. Values at or above HIDDEN_COLOR_FLAG carry the
   * hidden bit over the id the domino returns to; see below.
   */
  colorIds: Uint32Array;
}

/**
 * The colour an unpainted domino (colorIds[i] === 0, or a colorId whose
 * inventory entry has since been deleted) renders as.
 */
export const DEFAULT_DOMINO_COLOR: readonly [number, number, number] = [0xBB, 0xBB, 0xBB];

/**
 * Hiding a domino is stored as a flag *over* its colorId rather than in a column
 * of its own, so it inherits every mechanism a colorId already has for free:
 * undo/redo, the mode's cancel snapshot, the clipboard, and colorMemory's
 * survival across a regenerate all move colorIds around opaquely and needed no
 * changes for hiding to work through them.
 *
 * Two consequences worth knowing before touching any of the predicates that
 * read colorIds:
 *
 * - **Painting unhides, with no code to make it so.** Every write path stores a
 *   raw inventory inventoryNumber, or 0 to unpaint — all far below the flag — so
 *   assigning any color to a hidden domino clears the hidden bit as a side
 *   effect. A hidden domino's low bits are therefore frozen: they are the color
 *   it returns to, and nothing but unhiding can reveal them.
 * - **"Visible dominoes of color X" is plain equality**, needing no masking:
 *   a hidden value can never equal a small inventoryNumber or 0.
 *
 * Use arithmetic, never `|`/`&`. JS bitwise operators coerce to *signed* int32.
 * This flag sits safely below 2^31 so `|` would happen to work today, but a
 * wider flag would silently produce a negative, wrap on the way into the
 * Uint32Array, and then compare false against the unsigned value read back —
 * breaking commitDominoColors' "already this color" early-out. `+`/`-` has no
 * such cliff.
 */
export const HIDDEN_COLOR_FLAG = 0x40000000;

export const isHiddenColorId = (colorId: number) => colorId >= HIDDEN_COLOR_FLAG;

export const withHiddenColorId = (colorId: number) =>
  isHiddenColorId(colorId) ? colorId : colorId + HIDDEN_COLOR_FLAG;

export const withoutHiddenColorId = (colorId: number) =>
  isHiddenColorId(colorId) ? colorId - HIDDEN_COLOR_FLAG : colorId;

/**
 * Allocate space for `count` dominoes: origin position, STANDING (0), not
 * turned (direction (1, 0)), unpainted (colorId 0). Deliberately imposes NO
 * layout — the parent element writes the positions afterward, and the
 * directions too if its dominoes turn.
 */
export function generateDominoes(count: number): DominoData {
  const directions = new Float32Array(count * 2);
  // Every direction's x starts at 1; its y is already 0.
  for (let i = 0; i < count; i++) directions[2 * i] = 1;
  return {
    capacity: count,
    count,
    positions: new Float32Array(count * 3),
    orientations: new Uint8Array(count),
    directions,
    colorIds: new Uint32Array(count), // zero-initialized = unpainted
  };
}

/** A cardinal direction on the build plane, used by domino-coloring arrow-key navigation. */
export type Direction = "+x" | "-x" | "+y" | "-y";

// Sub-millimetre slop so a domino at (nearly) the same coordinate as the
// reference isn't treated as strictly "beyond" it by floating point noise.
const DIRECTION_EPSILON = 1e-6;

/**
 * How close to exactly 45° off an arrow's direction a domino counts as on the
 * diagonal, in mm. Coarser than DIRECTION_EPSILON because positions are stored
 * as 32-bit floats, good only to a few hundred-thousandths of a millimetre at a
 * circle field's sizes.
 */
const ON_DIAGONAL_TOLERANCE_MM = 1e-3;

/**
 * The domino an arrow key steps to from `fromIndex`, going `direction`
 * (parent-relative mm), or undefined if there is none that way.
 *
 * Only dominoes less than 45° either side of the direction are considered, so
 * the four arrows share the view out between them like the four quarters of
 * an X, and one exactly on a diagonal belongs to neither arrow.
 * Of those, the closest is chosen, and of two equally close, the one more
 * nearly straight ahead.
 *
 * It reads only positions, so it makes no grid assumption. On a field it gives
 * exactly the next domino along the row or column: whole columns share one x
 * and whole rows one y, so that neighbor lies dead ahead and nothing else in
 * the cone is as close. On a circle field, where no two dominoes line up like
 * that, the cone is what keeps a step going the way the arrow points.
 * Measuring only along the direction (as this once did) let a domino a hair
 * further ahead but far off to the side win; counting the sideways distance
 * extra made a step on a circle passed over the circle whose dominoes sit
 * either side of an axis, for the one beyond with a domino on it.
 */
export function nearestInDirection(
  data: DominoData,
  fromIndex: number,
  direction: Direction,
): number | undefined {
  const axis = direction === "+x" || direction === "-x" ? 0 : 1;
  const sign = direction === "+x" || direction === "+y" ? 1 : -1;
  const sidewaysAxis = axis === 0 ? 1 : 0;

  const fromAlong = data.positions[3 * fromIndex + axis];
  const fromSideways = data.positions[3 * fromIndex + sidewaysAxis];

  let bestIndex: number | undefined;
  let bestDistance = Infinity;
  let bestSidewaysDistance = Infinity;

  // Measure every domino ahead and inside the 45° cone, keeping the closest.
  for (let i = 0; i < data.count; i++) {
    if (i === fromIndex) continue;
    const aheadDistance = (data.positions[3 * i + axis] - fromAlong) * sign;
    if (aheadDistance <= DIRECTION_EPSILON) continue;
    const sidewaysDistance = Math.abs(data.positions[3 * i + sidewaysAxis] - fromSideways);
    // Outside the cone: that domino belongs to one of the other arrows. One
    // exactly on its edge, at 45°, is left out too, so it can never be picked
    // by rounding alone (a circle of 8 has its dominoes at exactly 45° to each
    // other).
    if (sidewaysDistance >= aheadDistance - ON_DIAGONAL_TOLERANCE_MM) continue;

    const distance = Math.hypot(aheadDistance, sidewaysDistance);
    // An equal distance goes to the one more nearly straight ahead.
    if (
      distance < bestDistance - DIRECTION_EPSILON ||
      (Math.abs(distance - bestDistance) <= DIRECTION_EPSILON && sidewaysDistance < bestSidewaysDistance)
    ) {
      bestIndex = i;
      bestDistance = distance;
      bestSidewaysDistance = sidewaysDistance;
    }
  }

  return bestIndex;
}

/**
 * Slack for comparing domino centers, in mm. Positions are stored as 32-bit
 * floats, so two dominoes the layout put on one line can differ in their last
 * digits; this is far smaller than any real gap between two dominoes.
 */
const CENTER_COMPARE_TOLERANCE_MM = 1e-3;

/**
 * Shift+Arrow's selection: every domino whose center lies within the box
 * reaching the outer edges of the two corner dominoes (parent-relative mm), in
 * index order. `half` is the room each domino takes up, in its own terms.
 *
 * Two choices, each the fix for dominoes left out on a circle field:
 *
 * - **It tests each domino's center, not its whole outline.** A domino near
 *   the box's edge, turned at an angle, pokes a corner out past the box though
 *   its center is well inside.
 * - **The box reaches the corner dominoes' edges, not just their centers.**
 *   The dominoes of a circle don't line up, so a neighbor of a corner domino
 *   can have its center a little outside the line through the corner's center,
 *   while plainly belonging with it.
 *
 * On a field neither changes anything: every row and column lines up with the
 * corner dominoes, and the next row out has its center a whole pitch away,
 * well past the corner domino's edge.
 */
export function indicesWithCentersBetween(
  data: DominoData,
  firstCornerIndex: number,
  secondCornerIndex: number,
  half: SideHalfExtents,
): number[] {
  // Each corner domino's extent, measured round its turned outline.
  const cornerExtent = (cornerIndex: number) =>
    footprintBounds(
      data.positions[3 * cornerIndex],
      data.positions[3 * cornerIndex + 1],
      data.directions[2 * cornerIndex],
      data.directions[2 * cornerIndex + 1],
      half,
    );
  const first = cornerExtent(firstCornerIndex);
  const second = cornerExtent(secondCornerIndex);

  // The box holding both, widened by the tolerance.
  const minX = Math.min(first.minX, second.minX) - CENTER_COMPARE_TOLERANCE_MM;
  const maxX = Math.max(first.maxX, second.maxX) + CENTER_COMPARE_TOLERANCE_MM;
  const minY = Math.min(first.minY, second.minY) - CENTER_COMPARE_TOLERANCE_MM;
  const maxY = Math.max(first.maxY, second.maxY) + CENTER_COMPARE_TOLERANCE_MM;

  // Every domino whose center falls inside it.
  const result: number[] = [];
  for (let i = 0; i < data.count; i++) {
    const x = data.positions[3 * i];
    const y = data.positions[3 * i + 1];
    if (x >= minX && x <= maxX && y >= minY && y <= maxY) result.push(i);
  }
  return result;
}
