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

import { footprintBounds } from "../../utils/orientedRect";
import type { DominoSize } from "../../form-factors/base";
import { newFaceHalfExtents, readFaceHalfExtents, type DominoFaces } from "./faces";

/**
 * How a domino sits on the surface its element lays it out on — the build
 * plane for a field, the board's face for a heck wall (see `dominoSurface` in
 * object-types/base.ts). Always measured against that surface, never the
 * world:
 *
 * - **STANDING** on an end, a thickness-by-width face down, as tall as a domino
 *   is long. Every field and circle field domino.
 * - **SIDEWAYS** on a long narrow edge, a thickness-by-length face down, as tall
 *   as a domino is wide. Kept for sideways dominoes in fields, which no element
 *   lays yet.
 * - **FLAT** on a broad face, a width-by-length face down, as tall as a domino
 *   is thick. A heck wall's dominoes. Builders call those "sideways", because
 *   the board they lie on stands up: in the world they are 24 mm high and 48 mm
 *   wide (for pro). Against their own surface they are flat, and that is the
 *   word the code uses.
 */
export const ORIENTATION = { STANDING: 0, SIDEWAYS: 1, FLAT: 2 } as const;

/** One of the ORIENTATION values. */
export type DominoOrientation = (typeof ORIENTATION)[keyof typeof ORIENTATION];

/**
 * A domino's three measurements as it sits on its surface, in mm: how far it
 * reaches along its direction (`DominoData.directions`), across it, and up off
 * the surface.
 *
 * A standing or sideways domino's direction runs along its thickness, the way
 * it falls. A flat domino doesn't fall, so its direction is the way its length
 * runs instead: an unturned flat domino, direction (1, 0), lies with its length
 * along the surface's x and its width along its y, which is how a heck wall's
 * dominoes lie.
 *
 * Everything that needs a domino's footprint or height reads it from here — the
 * drawing (dominoes/modeller.tsx) and the footprint (dominoes/footprint.ts) — so
 * the three orientations are defined once.
 */
export function orientedDominoSize(
  size: DominoSize,
  orientation: DominoOrientation,
): { along: number; across: number; up: number } {
  switch (orientation) {
    case ORIENTATION.SIDEWAYS:
      return { along: size.thickness, across: size.length, up: size.width };
    case ORIENTATION.FLAT:
      return { along: size.length, across: size.width, up: size.thickness };
    default:
      return { along: size.thickness, across: size.width, up: size.length };
  }
}

/**
 * How deep a domino's tile is, out of the coloring plane, for an element colored
 * on a plane of its own (a fall wall). In domino coloring such an element's
 * dominoes are each drawn as a thin tile the shape of the part of it that is
 * seen (dominoes/modeller.tsx), as deep as a domino lying flat, so a picture
 * laid over it layers above and below the tiles as it does on a heck wall.
 */
export const coloringTileDepth = (size: DominoSize) => size.thickness;

/**
 * Per-domino columns for one parent element. Buffers are mutated in place; the
 * store bumps a version counter to signal consumers. Domino indices are stable
 * for the element's life — nothing ever compacts or swap-removes a buffer — which
 * is what the operation/undo stack leans on when it names "domino 4812".
 *
 * ## What this can describe
 *
 * - **One element's dominoes.** Each element has its own DominoData, stored
 *   under its id.
 * - **On one flat surface per element.** The surface is the element's to say
 *   (`dominoSurface` in object-types/base.ts): the build plane for a field, the
 *   face of the board for a heck wall. It can sit anywhere in the world at any
 *   angle, tilted or standing up, but it is always a flat plane, and there is
 *   only one. Something curved, or something made of several faces each
 *   colored on its own (a cube), would need more than this.
 * - **Anywhere on that surface**, with each domino's base raised off it by its
 *   z: 0 for most elements, and the height of the stair it stands on for a
 *   fall wall.
 * - **Turned to any angle about the surface's perpendicular** — on the build
 *   plane that is the vertical — through `directions`.
 * - **Standing, sideways or flat against the surface**, through
 *   `orientations`. The column is per domino and the drawing reads it per
 *   domino, but **an element lays every domino the same way**: the footprint
 *   that hit tests, image sampling and printed plans measure is worked out
 *   once per element, from its `dominoOrientation`. An element mixing
 *   orientations would need no change here, only that footprint code reading
 *   this column instead.
 * - **A color, or hidden**, through `colorIds`.
 */
export interface DominoData {
  /** allocated domino slots */
  capacity: number;
  /** dominoes in use */
  count: number;
  /**
   * stride 3: x,y,z per domino, in mm on the element's domino surface, measured
   * from its lower-left corner (`dominoSurface` in object-types/base.ts; for
   * most elements that is the corner of bounds() on the build plane). z is
   * how far the domino's base sits off the surface: 0 for most elements, and
   * the height of its stair for a fall wall, whose dominoes stand on stairs.
   */
  positions: Float32Array;
  /**
   * ORIENTATION per domino. The drawing reads this; the footprint reads the
   * element's `dominoOrientation` (see above), and the element's modeller
   * writes that same value into every domino.
   */
  orientations: Uint8Array;
  /**
   * stride 2: the direction each domino faces on its surface, as a unit vector
   * (x, y) — along its thickness for a standing or sideways domino, which is
   * the way it falls, and along its length for a flat one (see
   * orientedDominoSize). (1, 0) is a domino that hasn't been turned. Kept as a
   * vector rather than an angle so drawing and hit-testing need no cos or sin
   * per domino; utils/orientedRect.ts does the geometry.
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
 * Allocate space for `count` dominoes: origin position, `orientation` (STANDING
 * unless told otherwise), not turned (direction (1, 0)), unpainted (colorId 0).
 * Deliberately imposes NO layout — the parent element writes the positions
 * afterward, and the directions too if its dominoes turn.
 */
export function generateDominoes(
  count: number,
  orientation: DominoOrientation = ORIENTATION.STANDING,
): DominoData {
  const directions = new Float32Array(count * 2);
  // Every direction's x starts at 1; its y is already 0.
  for (let i = 0; i < count; i++) directions[2 * i] = 1;
  return {
    capacity: count,
    count,
    positions: new Float32Array(count * 3),
    orientations: new Uint8Array(count).fill(orientation),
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
 * The domino an arrow key steps to from `fromIndex`, going `direction`, or
 * undefined if there is none that way. Measured on the dominoes' faces
 * (dominoes/faces.ts), the parts domino coloring sees, in coloring-plane mm.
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
 *
 * `followAxes` replaces the cone with a narrower test: a domino counts only if
 * its center lies within the starting domino's own span across the direction
 * of travel (its face's half-extents, which `faces` should hold without
 * Expand's room, so the toggle can't change where an arrow goes) — straight
 * ahead, as the domino itself sees it. The element type asks for this
 * (`arrowKeysFollowAxes` in object-types/base.ts) when its dominoes lie in rows
 * and columns, and its faces are then never turned, so left/right are taken
 * along x and down/up along y.
 *
 * A heck wall's staggered rows are why it is a span rather than an exact line.
 * There the nearest domino in the next row up sits closer than the next one
 * along the row, at an angle that depends on the domino's size, so no fixed
 * cone keeps Left/Right in the row; but the next row is a whole domino width
 * away, outside the span. Up/Down from the middle of a row finds the staggered
 * neighbors half a pitch off, outside the span too, and goes to the domino
 * directly below, two rows away. At the wall's ends, though, a row's end domino
 * is off from the one below by only the overlap, well inside the span, so Down
 * walks straight down the edge rather than skipping a row (an exact-line test
 * did skip it).
 */
export function nearestInDirection(
  faces: DominoFaces,
  fromIndex: number,
  direction: Direction,
  followAxes = false,
): number | undefined {
  const axis = direction === "+x" || direction === "-x" ? 0 : 1;
  const sign = direction === "+x" || direction === "+y" ? 1 : -1;
  const sidewaysAxis = axis === 0 ? 1 : 0;

  const fromAlong = faces.centers[2 * fromIndex + axis];
  const fromSideways = faces.centers[2 * fromIndex + sidewaysAxis];

  let bestIndex: number | undefined;
  let bestDistance = Infinity;
  let bestSidewaysDistance = Infinity;

  // With followAxes, how far the starting domino reaches to either side of the
  // direction of travel: across x for Up/Down, across y for Left/Right.
  const fromHalf = readFaceHalfExtents(faces, fromIndex, newFaceHalfExtents());
  const spanBelow = followAxes ? (sidewaysAxis === 0 ? fromHalf.left : fromHalf.down) : 0;
  const spanAbove = followAxes ? (sidewaysAxis === 0 ? fromHalf.right : fromHalf.up) : 0;

  // Measure every domino ahead and inside the cone (or the span), keeping the
  // closest.
  for (let i = 0; i < faces.count; i++) {
    if (i === fromIndex) continue;
    const aheadDistance = (faces.centers[2 * i + axis] - fromAlong) * sign;
    if (aheadDistance <= DIRECTION_EPSILON) continue;
    const sidewaysOffset = faces.centers[2 * i + sidewaysAxis] - fromSideways;
    const sidewaysDistance = Math.abs(sidewaysOffset);
    if (followAxes) {
      // Outside the starting domino's span: not straight ahead. One exactly on
      // the span's edge is left out, so a neighbor a whole domino off to the
      // side, with no gap between, never counts.
      const span = sidewaysOffset < 0 ? spanBelow : spanAbove;
      if (sidewaysDistance >= span - CENTER_COMPARE_TOLERANCE_MM) continue;
    } else {
      // Outside the cone: that domino belongs to one of the other arrows. One
      // exactly on its edge, at 45°, is left out too, so it can never be picked
      // by rounding alone (a circle of 8 has its dominoes at exactly 45° to each
      // other).
      if (sidewaysDistance >= aheadDistance - ON_DIAGONAL_TOLERANCE_MM) continue;
    }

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
 * reaching the outer edges of the two corner dominoes, in index order. Measured
 * on the dominoes' faces (dominoes/faces.ts) as they are drawn, Expand
 * included.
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
  faces: DominoFaces,
  firstCornerIndex: number,
  secondCornerIndex: number,
): number[] {
  // Each corner domino's extent, measured round its turned outline.
  const cornerExtent = (cornerIndex: number) =>
    footprintBounds(
      faces.centers[2 * cornerIndex],
      faces.centers[2 * cornerIndex + 1],
      faces.directions[2 * cornerIndex],
      faces.directions[2 * cornerIndex + 1],
      readFaceHalfExtents(faces, cornerIndex, newFaceHalfExtents()),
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
  for (let i = 0; i < faces.count; i++) {
    const x = faces.centers[2 * i];
    const y = faces.centers[2 * i + 1];
    if (x >= minX && x <= maxX && y >= minY && y <= maxY) result.push(i);
  }
  return result;
}
