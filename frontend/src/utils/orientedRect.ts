/**
 * Turned rectangles on the build plane: the footprint of a domino that may face
 * any way, measured against points and against ordinary (axis-aligned)
 * rectangles such as a rubber band.
 *
 * A footprint is described the way the domino data stores it: a center, a
 * direction, and how far the footprint reaches on each side.
 * - The **direction** is a unit vector along the domino's thickness, the way a
 *   standing domino falls. (1, 0) is a domino that hasn't been turned, its
 *   thickness along x and its width along y. Kept as a vector rather than an
 *   angle so that nothing here needs a cos or sin per domino.
 * - **Across** is the direction a quarter-turn counter-clockwise from it, along
 *   the domino's width: (-directionY, directionX).
 * - The **half-extents** say how far the footprint reaches from the center on
 *   each side, in the domino's own terms: `left`/`right` back and forward along
 *   the direction, `down`/`up` back and forward across it. They are per side,
 *   not per axis, because the room an element gives its dominoes can be uneven,
 *   which means the footprint's own middle need not be the domino's center.
 *
 * Pure geometry with no imports, so the Build Designer and the Structure
 * Designer could both use it without either importing the other.
 */

/** How far a footprint reaches from its center on each side, in the domino's own terms (see above). */
export interface SideHalfExtents {
  left: number;
  right: number;
  down: number;
  up: number;
}

/** An axis-aligned rectangle on the build plane. */
export interface AlignedRect {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * A footprint put into the form the tests below work in: its true middle, the
 * two unit vectors along its sides, and its half-length along each.
 */
interface centeredFootprint {
  middleX: number;
  middleY: number;
  /** Unit vector along the thickness (the direction). */
  alongX: number;
  alongY: number;
  /** Unit vector along the width (across). */
  acrossX: number;
  acrossY: number;
  halfAlong: number;
  halfAcross: number;
}

function centeredFootprint(
  centerX: number,
  centerY: number,
  directionX: number,
  directionY: number,
  half: SideHalfExtents,
): centeredFootprint {
  // How far the footprint's own middle sits from the domino's center, along
  // each of the domino's two axes: half the difference between opposite sides.
  const middleAlong = (half.right - half.left) / 2;
  const middleAcross = (half.up - half.down) / 2;
  const acrossX = -directionY;
  const acrossY = directionX;
  return {
    middleX: centerX + directionX * middleAlong + acrossX * middleAcross,
    middleY: centerY + directionY * middleAlong + acrossY * middleAcross,
    alongX: directionX,
    alongY: directionY,
    acrossX,
    acrossY,
    halfAlong: (half.left + half.right) / 2,
    halfAcross: (half.down + half.up) / 2,
  };
}

/**
 * The footprint's four corners, in order round it. Written into `corners` (an
 * array of at least eight numbers: x0, y0, x1, y1, …) so a loop over thousands
 * of dominoes can reuse one array.
 */
export function footprintCorners(
  centerX: number,
  centerY: number,
  directionX: number,
  directionY: number,
  half: SideHalfExtents,
  corners: number[] | Float64Array,
): void {
  const footprint = centeredFootprint(centerX, centerY, directionX, directionY, half);
  const alongX = footprint.alongX * footprint.halfAlong;
  const alongY = footprint.alongY * footprint.halfAlong;
  const acrossX = footprint.acrossX * footprint.halfAcross;
  const acrossY = footprint.acrossY * footprint.halfAcross;
  // Back-down, forward-down, forward-up, back-up.
  corners[0] = footprint.middleX - alongX - acrossX;
  corners[1] = footprint.middleY - alongY - acrossY;
  corners[2] = footprint.middleX + alongX - acrossX;
  corners[3] = footprint.middleY + alongY - acrossY;
  corners[4] = footprint.middleX + alongX + acrossX;
  corners[5] = footprint.middleY + alongY + acrossY;
  corners[6] = footprint.middleX - alongX + acrossX;
  corners[7] = footprint.middleY - alongY + acrossY;
}

/**
 * The smallest axis-aligned rectangle holding the footprint. Exactly the
 * footprint itself for a domino that hasn't been turned.
 */
export function footprintBounds(
  centerX: number,
  centerY: number,
  directionX: number,
  directionY: number,
  half: SideHalfExtents,
): AlignedRect {
  const footprint = centeredFootprint(centerX, centerY, directionX, directionY, half);
  // How far the footprint reaches along x and along y: each side's half-length
  // contributes by how much that side leans towards the axis.
  const reachX =
    Math.abs(footprint.alongX) * footprint.halfAlong +
    Math.abs(footprint.acrossX) * footprint.halfAcross;
  const reachY =
    Math.abs(footprint.alongY) * footprint.halfAlong +
    Math.abs(footprint.acrossY) * footprint.halfAcross;
  return {
    minX: footprint.middleX - reachX,
    maxX: footprint.middleX + reachX,
    minY: footprint.middleY - reachY,
    maxY: footprint.middleY + reachY,
  };
}

/**
 * Whether the footprint lies wholly inside `rect` (touching its edge counts as
 * inside). A footprint is inside a rectangle exactly when its corners are, which
 * is when the rectangle holding it is.
 */
export function footprintInsideRect(
  centerX: number,
  centerY: number,
  directionX: number,
  directionY: number,
  half: SideHalfExtents,
  rect: AlignedRect,
): boolean {
  const bounds = footprintBounds(centerX, centerY, directionX, directionY, half);
  return (
    bounds.minX >= rect.minX &&
    bounds.maxX <= rect.maxX &&
    bounds.minY >= rect.minY &&
    bounds.maxY <= rect.maxY
  );
}

/**
 * Whether the footprint and `rect` overlap at all (touching counts). Uses the
 * separating-axis test: two rectangles are apart exactly when, looking along
 * one of their edge directions, their shadows don't meet. That leaves four
 * directions to try — x and y for the rectangle, and the footprint's own two —
 * and the first two are just a comparison of the footprint's bounds.
 */
export function footprintTouchesRect(
  centerX: number,
  centerY: number,
  directionX: number,
  directionY: number,
  half: SideHalfExtents,
  rect: AlignedRect,
): boolean {
  // Along x and y: the rectangle against the footprint's bounds.
  const bounds = footprintBounds(centerX, centerY, directionX, directionY, half);
  if (bounds.maxX < rect.minX || bounds.minX > rect.maxX) return false;
  if (bounds.maxY < rect.minY || bounds.minY > rect.maxY) return false;
  // A footprint square to the axes is its own bounds, so that was the whole
  // test. This is every domino of an ordinary field, so it is worth skipping
  // the rest for.
  if (directionX === 0 || directionY === 0) return true;

  // Along the footprint's own two sides: the footprint's shadow is its
  // half-length either side of its middle; the rectangle's is found by how far
  // its middle is along that side plus how far its half-sizes reach.
  const footprint = centeredFootprint(centerX, centerY, directionX, directionY, half);
  const rectHalfX = (rect.maxX - rect.minX) / 2;
  const rectHalfY = (rect.maxY - rect.minY) / 2;
  const betweenX = (rect.minX + rect.maxX) / 2 - footprint.middleX;
  const betweenY = (rect.minY + rect.maxY) / 2 - footprint.middleY;
  // Along the thickness.
  const rectReachAlong = Math.abs(footprint.alongX) * rectHalfX + Math.abs(footprint.alongY) * rectHalfY;
  const distanceAlong = Math.abs(betweenX * footprint.alongX + betweenY * footprint.alongY);
  if (distanceAlong > footprint.halfAlong + rectReachAlong) return false;
  // Across, along the width.
  const rectReachAcross =
    Math.abs(footprint.acrossX) * rectHalfX + Math.abs(footprint.acrossY) * rectHalfY;
  const distanceAcross = Math.abs(betweenX * footprint.acrossX + betweenY * footprint.acrossY);
  return distanceAcross <= footprint.halfAcross + rectReachAcross;
}

/** Whether the point (`pointX`, `pointY`) is inside the footprint (on its edge counts). */
export function pointInFootprint(
  centerX: number,
  centerY: number,
  directionX: number,
  directionY: number,
  half: SideHalfExtents,
  pointX: number,
  pointY: number,
): boolean {
  // Measure the point from the domino's center along its own two axes, then
  // compare with how far the footprint reaches on that side.
  const offsetX = pointX - centerX;
  const offsetY = pointY - centerY;
  const along = offsetX * directionX + offsetY * directionY;
  const across = -offsetX * directionY + offsetY * directionX;
  return along >= -half.left && along <= half.right && across >= -half.down && across <= half.up;
}
