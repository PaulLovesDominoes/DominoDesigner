import type { DominoSize } from "../../form-factors/base";
import type { DominoSurface, WorldVector } from "../object-types/base";
import type { DominoFaces } from "./faces";
import { orientedDominoSize, type DominoData, type DominoOrientation } from "./object-model";

/**
 * The part of each domino that can be seen looking straight at a coloring
 * plane, as a face on that plane (see faces.ts): for an element whose dominoes
 * are seen from the side and partly hide one another. A fall wall is the case
 * it was written for: each row stands in front of the row behind it, which
 * shows only its top above them.
 *
 * Two steps, for every domino:
 *
 * 1. **Project it onto the plane.** Its box's eight corners are found in the
 *    world, then measured across the plane and up it, giving the rectangle the
 *    box covers when seen straight on, and out from the plane toward the
 *    viewer, giving how near its front and back are.
 * 2. **Take away what nearer dominoes cover.** Every domino wholly in front of
 *    it (its back nearer the viewer than this one's front) hides whatever part
 *    of this one's rectangle the two share. What is left is the face.
 *
 * Its limits, all deliberate:
 * - It measures the bounding rectangle of each box's corners, which is exact
 *   only for a box square to the view, like a fall wall's. A box turned to the
 *   view would be given the rectangle round it.
 * - What is left once the covered parts are taken away may not be a
 *   rectangle (a domino covered in the middle but not at its ends). A face is
 *   always a rectangle, so it is then the rectangle round what is left.
 * - A domino wholly covered gets an empty face: no size, at the middle of
 *   where it would be seen.
 * - Only a domino wholly in front of another covers it. Two that are each
 *   partly in front of the other (crossing, or leaning together) cover nothing
 *   of each other.
 * - It goes by where the dominoes are alone. A hidden domino (one colored
 *   Hide) still covers the ones behind it, and nothing but dominoes covers
 *   anything.
 *
 * To stay quick on thousands of dominoes, each domino's rectangle is put in the
 * cells of a grid it overlaps, and a domino only looks for what covers it in
 * its own cells. Every cell is at least as large as the largest rectangle, so a
 * rectangle lies in at most four, and the work grows about as fast as the count
 * of dominoes.
 */

/** Below this (mm), two lengths are the same and a leftover piece is nothing. */
const VISIBLE_FACE_EPS = 1e-6;

/** A rectangle on the coloring plane, in mm from its lower-left corner. */
interface PlaneRect {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** The same direction out of a surface that surfaceTransform.ts's surfaceOutward gives: across × up. */
function outwardOf(surface: DominoSurface): WorldVector {
  const a = surface.across;
  const u = surface.up;
  return { x: a.y * u.z - a.z * u.y, y: a.z * u.x - a.x * u.z, z: a.x * u.y - a.y * u.x };
}

/**
 * The pieces of `pieces` that `cut` leaves uncovered. Each piece `cut` overlaps
 * is split into up to four: the parts to its left and right, full height, and
 * the parts below and above it, between those two.
 */
function subtractRect(pieces: PlaneRect[], cut: PlaneRect): PlaneRect[] {
  const left: PlaneRect[] = [];
  // Each piece, kept whole if the cut misses it, else split round the cut.
  for (const piece of pieces) {
    const overlaps =
      cut.minX < piece.maxX - VISIBLE_FACE_EPS &&
      cut.maxX > piece.minX + VISIBLE_FACE_EPS &&
      cut.minY < piece.maxY - VISIBLE_FACE_EPS &&
      cut.maxY > piece.minY + VISIBLE_FACE_EPS;
    if (!overlaps) {
      left.push(piece);
      continue;
    }
    const middleMinX = Math.max(piece.minX, cut.minX);
    const middleMaxX = Math.min(piece.maxX, cut.maxX);
    if (cut.minX > piece.minX + VISIBLE_FACE_EPS) {
      left.push({ minX: piece.minX, maxX: cut.minX, minY: piece.minY, maxY: piece.maxY });
    }
    if (cut.maxX < piece.maxX - VISIBLE_FACE_EPS) {
      left.push({ minX: cut.maxX, maxX: piece.maxX, minY: piece.minY, maxY: piece.maxY });
    }
    if (cut.minY > piece.minY + VISIBLE_FACE_EPS) {
      left.push({ minX: middleMinX, maxX: middleMaxX, minY: piece.minY, maxY: cut.minY });
    }
    if (cut.maxY < piece.maxY - VISIBLE_FACE_EPS) {
      left.push({ minX: middleMinX, maxX: middleMaxX, minY: cut.maxY, maxY: piece.maxY });
    }
  }
  return left;
}

/**
 * Each domino's visible face on `coloringPlane`.
 *
 * `data` is laid out on `dominoSurface` (positions measured from its lower-left
 * corner, each raised off it by its z), every domino `orientation` and of
 * `size`. The faces are in mm on the coloring plane from its lower-left
 * corner, as every face is, and none is turned: each runs along the plane's
 * across and up.
 */
export function visibleDominoFaces(
  data: DominoData,
  size: DominoSize,
  orientation: DominoOrientation,
  dominoSurface: DominoSurface,
  coloringPlane: DominoSurface,
): DominoFaces {
  const count = data.count;
  const oriented = orientedDominoSize(size, orientation);
  const surfaceOut = outwardOf(dominoSurface);
  const planeOut = outwardOf(coloringPlane);

  // ── Step 1: each domino's rectangle on the plane, and its nearest and
  // farthest distance toward the viewer ──
  const rectMinX = new Float64Array(count);
  const rectMaxX = new Float64Array(count);
  const rectMinY = new Float64Array(count);
  const rectMaxY = new Float64Array(count);
  const nearest = new Float64Array(count);
  const farthest = new Float64Array(count);
  let largestWidth = 0;
  let largestHeight = 0;
  // Each domino.
  for (let i = 0; i < count; i++) {
    const centerX = data.positions[3 * i];
    const centerY = data.positions[3 * i + 1];
    const base = data.positions[3 * i + 2];
    const directionX = data.directions[2 * i];
    const directionY = data.directions[2 * i + 1];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let near = -Infinity;
    let far = Infinity;
    // Each of the box's eight corners: half its size either way along its
    // direction, either way across it, and at its bottom or top.
    for (let corner = 0; corner < 8; corner++) {
      const along = (corner & 1 ? 0.5 : -0.5) * oriented.along;
      const across = (corner & 2 ? 0.5 : -0.5) * oriented.across;
      const height = base + (corner & 4 ? oriented.up : 0);
      // The corner on the domino surface: along the direction, then across
      // it (a quarter-turn counter-clockwise from it).
      const onSurfaceX = centerX + directionX * along - directionY * across;
      const onSurfaceY = centerY + directionY * along + directionX * across;
      // The corner in the world, measured from the coloring plane's corner.
      const offsetX =
        dominoSurface.origin.x - coloringPlane.origin.x +
        dominoSurface.across.x * onSurfaceX + dominoSurface.up.x * onSurfaceY + surfaceOut.x * height;
      const offsetY =
        dominoSurface.origin.y - coloringPlane.origin.y +
        dominoSurface.across.y * onSurfaceX + dominoSurface.up.y * onSurfaceY + surfaceOut.y * height;
      const offsetZ =
        dominoSurface.origin.z - coloringPlane.origin.z +
        dominoSurface.across.z * onSurfaceX + dominoSurface.up.z * onSurfaceY + surfaceOut.z * height;
      // How far across the plane, up it and out of it that is: a dot product
      // with a unit direction measures how far along it an offset reaches.
      const planeX = offsetX * coloringPlane.across.x + offsetY * coloringPlane.across.y + offsetZ * coloringPlane.across.z;
      const planeY = offsetX * coloringPlane.up.x + offsetY * coloringPlane.up.y + offsetZ * coloringPlane.up.z;
      const out = offsetX * planeOut.x + offsetY * planeOut.y + offsetZ * planeOut.z;
      minX = Math.min(minX, planeX);
      maxX = Math.max(maxX, planeX);
      minY = Math.min(minY, planeY);
      maxY = Math.max(maxY, planeY);
      near = Math.max(near, out);
      far = Math.min(far, out);
    }
    rectMinX[i] = minX;
    rectMaxX[i] = maxX;
    rectMinY[i] = minY;
    rectMaxY[i] = maxY;
    nearest[i] = near;
    farthest[i] = far;
    largestWidth = Math.max(largestWidth, maxX - minX);
    largestHeight = Math.max(largestHeight, maxY - minY);
  }

  // ── The grid of cells, each at least as large as the largest rectangle ──
  let gridMinX = Infinity;
  let gridMinY = Infinity;
  let gridMaxX = -Infinity;
  let gridMaxY = -Infinity;
  // Each domino's rectangle, to find how far the grid must reach.
  for (let i = 0; i < count; i++) {
    gridMinX = Math.min(gridMinX, rectMinX[i]);
    gridMinY = Math.min(gridMinY, rectMinY[i]);
    gridMaxX = Math.max(gridMaxX, rectMaxX[i]);
    gridMaxY = Math.max(gridMaxY, rectMaxY[i]);
  }
  const cellWidth = Math.max(largestWidth, VISIBLE_FACE_EPS);
  const cellHeight = Math.max(largestHeight, VISIBLE_FACE_EPS);
  const columns = count > 0 ? Math.floor((gridMaxX - gridMinX) / cellWidth) + 1 : 0;
  const rows = count > 0 ? Math.floor((gridMaxY - gridMinY) / cellHeight) + 1 : 0;
  const cellColumnOf = (x: number) => Math.min(columns - 1, Math.max(0, Math.floor((x - gridMinX) / cellWidth)));
  const cellRowOf = (y: number) => Math.min(rows - 1, Math.max(0, Math.floor((y - gridMinY) / cellHeight)));

  // The dominoes in each cell, kept as one list sorted by cell: cellStarts[c]
  // is where cell c's dominoes begin in cellDominoes, and cellStarts[c + 1]
  // where they end. Built in two passes, counting and then filling.
  const cellStarts = new Int32Array(columns * rows + 1);
  // Count each domino into every cell its rectangle overlaps.
  for (let i = 0; i < count; i++) {
    for (let row = cellRowOf(rectMinY[i]); row <= cellRowOf(rectMaxY[i]); row++) {
      for (let column = cellColumnOf(rectMinX[i]); column <= cellColumnOf(rectMaxX[i]); column++) {
        cellStarts[row * columns + column + 1]++;
      }
    }
  }
  // Running totals turn the counts into where each cell's list starts.
  for (let cell = 0; cell < columns * rows; cell++) cellStarts[cell + 1] += cellStarts[cell];
  const cellDominoes = new Int32Array(cellStarts[columns * rows]);
  const cellFill = cellStarts.slice(0, columns * rows);
  // Put each domino into those same cells.
  for (let i = 0; i < count; i++) {
    for (let row = cellRowOf(rectMinY[i]); row <= cellRowOf(rectMaxY[i]); row++) {
      for (let column = cellColumnOf(rectMinX[i]); column <= cellColumnOf(rectMaxX[i]); column++) {
        cellDominoes[cellFill[row * columns + column]++] = i;
      }
    }
  }

  // ── Step 2: take away from each rectangle what nearer dominoes cover ──
  const centers = new Float64Array(2 * count);
  const directions = new Float64Array(2 * count);
  const halfExtents = new Float64Array(4 * count);
  // Which domino last looked at each one, so a domino in two of its cells is
  // only taken away once. One more than the looking domino's index, so the
  // array's starting zeroes mean "nobody yet".
  const lastLookedAtBy = new Int32Array(count);
  // Each domino.
  for (let i = 0; i < count; i++) {
    let pieces: PlaneRect[] = [
      { minX: rectMinX[i], maxX: rectMaxX[i], minY: rectMinY[i], maxY: rectMaxY[i] },
    ];
    // Each cell this domino's rectangle overlaps.
    for (let row = cellRowOf(rectMinY[i]); row <= cellRowOf(rectMaxY[i]) && pieces.length > 0; row++) {
      for (let column = cellColumnOf(rectMinX[i]); column <= cellColumnOf(rectMaxX[i]); column++) {
        const cell = row * columns + column;
        // Each other domino in the cell, not looked at already.
        for (let k = cellStarts[cell]; k < cellStarts[cell + 1]; k++) {
          const other = cellDominoes[k];
          if (other === i || lastLookedAtBy[other] === i + 1) continue;
          lastLookedAtBy[other] = i + 1;
          // Only one wholly in front covers it: its back nearer than this one's front.
          if (farthest[other] < nearest[i] - VISIBLE_FACE_EPS) continue;
          pieces = subtractRect(pieces, {
            minX: rectMinX[other],
            maxX: rectMaxX[other],
            minY: rectMinY[other],
            maxY: rectMaxY[other],
          });
        }
      }
    }

    // The rectangle round whatever is left, or none at all.
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const piece of pieces) {
      minX = Math.min(minX, piece.minX);
      maxX = Math.max(maxX, piece.maxX);
      minY = Math.min(minY, piece.minY);
      maxY = Math.max(maxY, piece.maxY);
    }
    if (pieces.length === 0) {
      // Wholly covered: an empty face at the middle of where it would be seen.
      minX = maxX = (rectMinX[i] + rectMaxX[i]) / 2;
      minY = maxY = (rectMinY[i] + rectMaxY[i]) / 2;
    }
    centers[2 * i] = (minX + maxX) / 2;
    centers[2 * i + 1] = (minY + maxY) / 2;
    // Not turned: along the plane's across.
    directions[2 * i] = 1;
    directions[2 * i + 1] = 0;
    halfExtents[4 * i] = (maxX - minX) / 2;
    halfExtents[4 * i + 1] = (maxX - minX) / 2;
    halfExtents[4 * i + 2] = (maxY - minY) / 2;
    halfExtents[4 * i + 3] = (maxY - minY) / 2;
  }
  return { count, centers, directions, halfExtents };
}
