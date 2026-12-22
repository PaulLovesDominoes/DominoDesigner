/**
 * Turning the patch of picture a domino covers into a range of whole pixels to
 * read. Shared by every variant, so none of them range-checks anything and all
 * of them agree about which pixels belong to a domino.
 */

/**
 * The pixels to read for one domino: a rectangle of image pixels, both ends
 * included, guaranteed inside the image — and, for a domino turned at an angle,
 * which part of each row of that rectangle is actually under it.
 */
export interface PatchBounds {
  firstX: number;
  firstY: number;
  lastX: number;
  lastY: number;
  /**
   * Only for a domino turned at an angle, whose footprint fills only part of the
   * rectangle holding it. Two numbers per pixel row, from `firstY` down: the
   * first and last pixel of that row under the domino, both included. A row
   * whose last comes before its first has no pixels under it. Read through
   * `rowFirstX`/`rowLastX` rather than directly.
   *
   * Absent for a domino square to the axes, whose rows all run from `firstX` to
   * `lastX`.
   */
  rowSpans?: Int32Array;
}

/** The first pixel of row `y` that belongs to the patch. */
export const rowFirstX = (bounds: PatchBounds, y: number) =>
  bounds.rowSpans ? bounds.rowSpans[2 * (y - bounds.firstY)] : bounds.firstX;

/** The last pixel of row `y` that belongs to the patch; before `rowFirstX` when the row has none. */
export const rowLastX = (bounds: PatchBounds, y: number) =>
  bounds.rowSpans ? bounds.rowSpans[2 * (y - bounds.firstY) + 1] : bounds.lastX;

/**
 * Clamps a patch to the image and rounds it out to whole pixels, or returns null
 * when it misses the image entirely.
 *
 * Coordinates are in pixels with x running right and **y running down**, the way
 * image rows are stored — the caller flips build-plane Y, which runs up.
 *
 * The rectangle is allowed to hang off the image, since a picture may be
 * positioned so that only part of it lies over the dominoes; only the
 * overlapping part is read.
 */
export function resolvePatchBounds(
  pixels: ImageData,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): PatchBounds | null {
  const { width, height } = pixels;
  if (maxX <= 0 || minX >= width || maxY <= 0 || minY >= height) return null;

  const firstX = Math.max(0, Math.floor(minX));
  const firstY = Math.max(0, Math.floor(minY));
  // Math.max against the first index covers a patch smaller than one pixel,
  // which happens whenever the picture is scaled up past its own resolution:
  // without it the range would come out empty and the domino would be skipped.
  const lastX = Math.min(width - 1, Math.max(firstX, Math.ceil(maxX) - 1));
  const lastY = Math.min(height - 1, Math.max(firstY, Math.ceil(maxY) - 1));

  return { firstX, firstY, lastX, lastY };
}

/**
 * The row spans of the last turned patch, reused rather than allocated per
 * domino. Shared scratch is safe for the reason buckets.ts's tables are: a
 * mapping run reads one patch start to finish before resolving the next. So a
 * patch from `resolveTurnedPatchBounds` is good only until the next call.
 */
let rowSpanScratch = new Int32Array(0);

/**
 * The patch under a domino turned at an angle, or null when it misses the image
 * entirely. `corners` are the footprint's four corners in order round it, in
 * pixels (x0, y0, x1, y1, …), with y running down as for `resolvePatchBounds`.
 *
 * A pixel belongs to the domino when its center is inside the footprint, so
 * neighbouring turned dominoes, which fit together like tiles, each read their
 * own pixels and none of each other's. The rectangle holding the footprint
 * would read a corner of every neighbour.
 *
 * When the footprint is too small to hold any pixel's center — the picture
 * scaled up well past its own resolution — the one pixel under the footprint's
 * middle is read instead, pulled onto the image if it hangs off it, so a domino
 * the picture reaches is never skipped for being small (the same promise
 * `resolvePatchBounds` keeps for a patch smaller than a pixel).
 */
export function resolveTurnedPatchBounds(
  pixels: ImageData,
  corners: ArrayLike<number>,
): PatchBounds | null {
  const { width, height } = pixels;

  // The rectangle holding the footprint, to rule out a miss and to bound the rows.
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let corner = 0; corner < 4; corner++) {
    minX = Math.min(minX, corners[2 * corner]);
    maxX = Math.max(maxX, corners[2 * corner]);
    minY = Math.min(minY, corners[2 * corner + 1]);
    maxY = Math.max(maxY, corners[2 * corner + 1]);
  }
  if (maxX <= 0 || minX >= width || maxY <= 0 || minY >= height) return null;

  const firstY = Math.max(0, Math.floor(minY));
  const lastY = Math.min(height - 1, Math.max(firstY, Math.ceil(maxY) - 1));
  const rowCount = lastY - firstY + 1;
  if (rowSpanScratch.length < 2 * rowCount) rowSpanScratch = new Int32Array(2 * rowCount);

  // Each row: where the line through the row's pixel centers crosses the
  // footprint. The footprint has no dents, so the crossing is one stretch, from
  // the leftmost of its edges' crossings to the rightmost.
  let firstX = width;
  let lastX = -1;
  let pixelCount = 0;
  for (let y = firstY; y <= lastY; y++) {
    const lineY = y + 0.5;
    let crossingMinX = Infinity;
    let crossingMaxX = -Infinity;
    // Each edge, from one corner to the next round the footprint.
    for (let corner = 0; corner < 4; corner++) {
      const next = (corner + 1) % 4;
      const startX = corners[2 * corner];
      const startY = corners[2 * corner + 1];
      const endX = corners[2 * next];
      const endY = corners[2 * next + 1];
      if (lineY < Math.min(startY, endY) || lineY > Math.max(startY, endY)) continue;
      if (startY === endY) {
        // An edge lying along the line: both its ends are crossings.
        crossingMinX = Math.min(crossingMinX, startX, endX);
        crossingMaxX = Math.max(crossingMaxX, startX, endX);
      } else {
        const crossingX = startX + ((lineY - startY) * (endX - startX)) / (endY - startY);
        crossingMinX = Math.min(crossingMinX, crossingX);
        crossingMaxX = Math.max(crossingMaxX, crossingX);
      }
    }
    // The pixels whose centers (x + 0.5) fall within the crossing, kept on the image.
    const rowFirst = Math.max(0, Math.ceil(crossingMinX - 0.5));
    const rowLast = Math.min(width - 1, Math.floor(crossingMaxX - 0.5));
    rowSpanScratch[2 * (y - firstY)] = rowFirst;
    rowSpanScratch[2 * (y - firstY) + 1] = rowLast;
    if (rowLast >= rowFirst) {
      pixelCount += rowLast - rowFirst + 1;
      firstX = Math.min(firstX, rowFirst);
      lastX = Math.max(lastX, rowLast);
    }
  }

  if (pixelCount === 0) {
    // Too small to hold a pixel center: the pixel under its middle instead.
    const middleX = (minX + maxX) / 2;
    const middleY = (minY + maxY) / 2;
    const pixelX = Math.min(width - 1, Math.max(0, Math.floor(middleX)));
    const pixelY = Math.min(height - 1, Math.max(0, Math.floor(middleY)));
    return { firstX: pixelX, firstY: pixelY, lastX: pixelX, lastY: pixelY };
  }
  return { firstX, firstY, lastX, lastY, rowSpans: rowSpanScratch };
}