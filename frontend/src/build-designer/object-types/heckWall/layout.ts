/**
 * Where every domino of a heck wall goes: the pure geometry, with nothing
 * imported, so it runs the same in a unit test and in the element's modeller.
 *
 * A heck wall is a board leaning back from vertical with dominoes lying flat
 * against its face in a checkerboard, standing on a trigger board along its
 * bottom. Pulling the trigger board away lets every domino slide down at once.
 * Everything here is measured on the board's face, not on the floor: `u` runs
 * across the face from the board's left edge, `v` runs up the face from the
 * line where the face meets the floor. The tilt doesn't enter into it; the
 * element's object model turns these into the world.
 *
 * Terms used throughout, with L the domino's length and o the overlap:
 * - **Rows** are counted from the bottom, row 0 standing on the trigger board.
 *   Rows touch: each is one domino width above the last. Builders count from 1,
 *   so row 0 is their "row 1", an **odd row**, and row 1 is their first **even
 *   row**. The code says `isOddRow` in the builders' sense.
 * - A **regular** domino is one of the checkerboard proper. In an odd row they
 *   start at the pattern's left and are a **pitch** P = 2L − 2o apart, leaving a
 *   gap of L − 2o between neighbours. In an even row each one bridges a gap of
 *   the row below, resting on both its neighbours by the overlap o.
 * - An **end** domino closes a row off so the row above has something to rest
 *   on at the edge. Every even row starts with one, overhanging the odd row's
 *   left edge by o. How the right side ends is one of two choices:
 *   - **Option 1**, no end support: odd rows end with a regular domino (and a
 *     gap before it), and even rows end with an end domino overhanging by o.
 *     Odd rows hold N, even rows N + 1.
 *   - **Option 2**, odd row end support: odd rows end with an end domino right
 *     beside their last regular one, and even rows end with a regular domino.
 *     Every row holds N + 1.
 *   N is the number of regular dominoes in an odd row.
 * - The **pattern** is the rectangle the dominoes cover. Its width steps up by
 *   P / 2 at a time as N grows, alternating between the two options, so fitting
 *   a board means taking the widest pattern that fits. It is centered across
 *   the board.
 * - The **buildable height** is the part of the face above the trigger board:
 *   board height + floor gap − trigger board height.
 *
 * All lengths in mm.
 */

/** Everything that decides a heck wall's layout. All lengths in mm, measured on the face. */
export interface HeckWallLayoutSettings {
  /** The dominoes' length, which runs across the face. */
  dominoLength: number;
  /** The dominoes' width, which runs up the face and is the height of a row. */
  dominoWidth: number;
  /**
   * How far a domino rests on each of the two below it. Kept between none and
   * half a length, past which neighbours in a row would overlap.
   */
  overlap: number;
  /** The board's width across the face. */
  boardWidth: number;
  /** The board's own height up the face. */
  boardHeight: number;
  /** From the floor to the board's bottom edge, measured up the face. */
  floorGap: number;
  /** The trigger board's height up the face, from the floor. */
  triggerBoardHeight: number;
  /**
   * When true, the wall holds as many rows, and as many dominoes a row, as fit,
   * and the three counts below are ignored.
   */
  fitToBoard: boolean;
  /** Rows wanted. Capped at what fits the buildable height. */
  rowCount: number;
  /** N, the regular dominoes wanted in an odd row. Capped at what fits the board's width. */
  regularDominoesPerOddRow: number;
  /** True for Option 2, an end domino closing off every odd row. */
  oddRowEndSupport: boolean;
}

/** One domino: which row and place it is, and its center on the face. */
export interface HeckWallLayoutDomino {
  /** Counted from the bottom, from 0. */
  row: number;
  /** Counted from the left within its row, from 0. */
  place: number;
  /** Across the face from the board's left edge. */
  u: number;
  /** Up the face from the floor line. */
  v: number;
}

/** How many dominoes there are, row by row. All the indexing helpers below need. */
export interface HeckWallRowCounts {
  rowCount: number;
  /** In each odd row (row 0, 2, 4, …). */
  dominoesPerOddRow: number;
  /** In each even row (row 1, 3, 5, …). */
  dominoesPerEvenRow: number;
}

export interface HeckWallLayout extends HeckWallRowCounts {
  buildableHeight: number;
  /** The most rows the buildable height holds. */
  maxRowCount: number;
  /** N as laid out, after fitting or capping. 0 when nothing fits. */
  regularDominoesPerOddRow: number;
  /** Option 2 as laid out, after fitting. */
  oddRowEndSupport: boolean;
  /** The most regular dominoes a row of the laid-out option can hold across the board. */
  maxRegularDominoesPerOddRow: number;
  dominoCount: number;
  /** The width the dominoes cover. 0 when there are none. */
  patternWidth: number;
  /** Where the pattern's left edge falls, across the face from the board's left edge. */
  patternLeft: number;
  /** Row by row from the bottom, left to right within a row: the flat index order. */
  dominoes: HeckWallLayoutDomino[];
}

// Room for floating-point error when a pattern exactly fills a board: a board
// typed in as a whole number of patterns should take them all, not one fewer.
const FIT_TOLERANCE = 1e-6;

/** The overlap kept between none and half a domino length. */
export function clampedOverlap(overlap: number, dominoLength: number): number {
  return Math.min(Math.max(overlap, 0), dominoLength / 2);
}

/** The distance between neighbouring regular dominoes in a row, left edge to left edge. */
export function heckWallPitch(dominoLength: number, overlap: number): number {
  return 2 * dominoLength - 2 * clampedOverlap(overlap, dominoLength);
}

/** The part of the face above the trigger board, where dominoes go. Never negative. */
export function heckWallBuildableHeight(
  boardHeight: number,
  floorGap: number,
  triggerBoardHeight: number,
): number {
  return Math.max(0, boardHeight + floorGap - triggerBoardHeight);
}

/** The fewest regular dominoes an odd row can hold with each ending. */
function minimumRegularCount(oddRowEndSupport: boolean): number {
  // Option 1's even rows have an end domino at each side and a regular one in
  // every gap between, so a single regular domino would leave the two ends
  // overlapping each other. Option 2 works from one.
  return oddRowEndSupport ? 1 : 2;
}

/**
 * The width of the pattern with `regularCount` regular dominoes in each odd row
 * and the given ending, from the even rows' left overhang to the far right.
 */
export function heckWallPatternWidth(
  dominoLength: number,
  overlap: number,
  regularCount: number,
  oddRowEndSupport: boolean,
): number {
  const o = clampedOverlap(overlap, dominoLength);
  const pitch = heckWallPitch(dominoLength, o);
  return oddRowEndSupport
    ? // The odd rows' end domino reaches a full length past the last regular one.
      (regularCount - 1) * pitch + 2 * dominoLength + o
    : // The even rows' end domino overhangs the last regular one by o.
      (regularCount - 1) * pitch + dominoLength + 2 * o;
}

/**
 * The widest pattern that fits the board: how many regular dominoes, and which
 * ending. `regularCount` is 0 when not even the narrowest pattern fits.
 */
export function widestFittingPattern(
  dominoLength: number,
  overlap: number,
  boardWidth: number,
): { regularCount: number; oddRowEndSupport: boolean } {
  const o = clampedOverlap(overlap, dominoLength);
  const halfPitch = heckWallPitch(dominoLength, o) / 2;
  // Pattern widths run L + 2o + k × P/2 for k = 1, 2, 3, …, the odd steps being
  // Option 2 and the even ones Option 1 (see heckWallPatternWidth). The pitch
  // is at least a domino length (the overlap is at most half of one), so it is
  // zero only for a domino of no length, which fits nothing.
  if (halfPitch <= 0) return { regularCount: 0, oddRowEndSupport: true };
  const steps = Math.floor((boardWidth - dominoLength - 2 * o) / halfPitch + FIT_TOLERANCE);
  if (steps < 1) return { regularCount: 0, oddRowEndSupport: true };
  return steps % 2 === 1
    ? { regularCount: (steps - 1) / 2 + 1, oddRowEndSupport: true }
    : { regularCount: steps / 2 + 1, oddRowEndSupport: false };
}

/** The most regular dominoes an odd row can hold across the board with the given ending. */
export function maxRegularCount(
  dominoLength: number,
  overlap: number,
  boardWidth: number,
  oddRowEndSupport: boolean,
): number {
  const o = clampedOverlap(overlap, dominoLength);
  const pitch = heckWallPitch(dominoLength, o);
  // Solving heckWallPatternWidth ≤ boardWidth for the count.
  const widthOfOne = heckWallPatternWidth(dominoLength, o, 1, oddRowEndSupport);
  // As in widestFittingPattern, only a domino of no length has no pitch.
  if (pitch <= 0) return 0;
  const count = Math.floor((boardWidth - widthOfOne) / pitch + FIT_TOLERANCE) + 1;
  return count >= minimumRegularCount(oddRowEndSupport) ? count : 0;
}

/** Lays out a heck wall's dominoes. */
export function layoutHeckWall(settings: HeckWallLayoutSettings): HeckWallLayout {
  const length = settings.dominoLength;
  const o = clampedOverlap(settings.overlap, length);
  const pitch = heckWallPitch(length, o);

  // How many rows: as many as fit, or as many as asked for up to that.
  const buildableHeight = heckWallBuildableHeight(
    settings.boardHeight,
    settings.floorGap,
    settings.triggerBoardHeight,
  );
  const maxRowCount = Math.floor(buildableHeight / settings.dominoWidth + FIT_TOLERANCE);
  const rowCount = settings.fitToBoard
    ? maxRowCount
    : Math.min(Math.max(Math.floor(settings.rowCount), 0), maxRowCount);

  // How many regular dominoes in an odd row, and which ending: the widest
  // pattern that fits, or what was asked for capped at what fits.
  let regularCount: number;
  let oddRowEndSupport: boolean;
  if (settings.fitToBoard) {
    ({ regularCount, oddRowEndSupport } = widestFittingPattern(length, o, settings.boardWidth));
  } else {
    oddRowEndSupport = settings.oddRowEndSupport;
    const wanted = Math.floor(settings.regularDominoesPerOddRow);
    const most = maxRegularCount(length, o, settings.boardWidth, oddRowEndSupport);
    regularCount =
      wanted < minimumRegularCount(oddRowEndSupport) ? 0 : Math.min(wanted, most);
  }
  const maxRegularDominoesPerOddRow = maxRegularCount(length, o, settings.boardWidth, oddRowEndSupport);

  // An empty row means an empty wall, and vice versa, so the counts agree.
  if (regularCount === 0 || rowCount === 0) {
    return {
      buildableHeight,
      maxRowCount,
      rowCount: 0,
      regularDominoesPerOddRow: 0,
      oddRowEndSupport,
      maxRegularDominoesPerOddRow,
      dominoesPerOddRow: 0,
      dominoesPerEvenRow: 0,
      dominoCount: 0,
      patternWidth: 0,
      patternLeft: settings.boardWidth / 2,
      dominoes: [],
    };
  }

  const dominoesPerOddRow = regularCount + (oddRowEndSupport ? 1 : 0);
  const dominoesPerEvenRow = regularCount + 1;

  // Centered across the board. The pattern's left edge is the even rows' end
  // domino, o left of where the odd rows start, so the odd rows' first domino
  // starts o in from patternLeft.
  const patternWidth = heckWallPatternWidth(length, o, regularCount, oddRowEndSupport);
  const patternLeft = (settings.boardWidth - patternWidth) / 2;
  const oddRowStart = patternLeft + o;

  // The left edges of one odd and one even row, measured from oddRowStart.
  // Every row of a kind is the same, so they're worked out once.
  const oddRowLeftEdges: number[] = [];
  // The regular dominoes, a pitch apart.
  for (let k = 0; k < regularCount; k++) oddRowLeftEdges.push(k * pitch);
  // Option 2's end domino, right beside the last regular one.
  if (oddRowEndSupport) oddRowLeftEdges.push((regularCount - 1) * pitch + length);

  const evenRowLeftEdges: number[] = [];
  // The left end domino, overhanging the odd rows by o.
  evenRowLeftEdges.push(-o);
  // A regular domino over each gap of the row below, half a pitch in. Option 2
  // has one more, over the gap before the odd rows' end domino.
  const evenRegularCount = oddRowEndSupport ? regularCount : regularCount - 1;
  for (let k = 0; k < evenRegularCount; k++) evenRowLeftEdges.push(pitch / 2 + k * pitch);
  // Option 1's right end domino, overhanging the odd rows' last one by o.
  if (!oddRowEndSupport) evenRowLeftEdges.push((regularCount - 1) * pitch + o);

  // Every domino, row by row from the bottom, left to right within a row.
  const dominoes: HeckWallLayoutDomino[] = [];
  for (let row = 0; row < rowCount; row++) {
    // Row 0 stands on the trigger board, and each row sits a domino width
    // above the last.
    const v = settings.triggerBoardHeight + row * settings.dominoWidth + settings.dominoWidth / 2;
    const leftEdges = isOddRow(row) ? oddRowLeftEdges : evenRowLeftEdges;
    for (let place = 0; place < leftEdges.length; place++) {
      dominoes.push({ row, place, u: oddRowStart + leftEdges[place] + length / 2, v });
    }
  }

  return {
    buildableHeight,
    maxRowCount,
    rowCount,
    regularDominoesPerOddRow: regularCount,
    oddRowEndSupport,
    maxRegularDominoesPerOddRow,
    dominoesPerOddRow,
    dominoesPerEvenRow,
    dominoCount: dominoes.length,
    patternWidth,
    patternLeft,
    dominoes,
  };
}

/** True for an odd row in builders' terms (row 0, 2, 4, … counting from 0). */
export function isOddRow(row: number): boolean {
  return row % 2 === 0;
}

/** How many dominoes are in the given row. */
export function dominoesInRow(counts: HeckWallRowCounts, row: number): number {
  return isOddRow(row) ? counts.dominoesPerOddRow : counts.dominoesPerEvenRow;
}

/** The flat index of the first domino in the given row: everything in the rows below it. */
export function firstIndexOfRow(counts: HeckWallRowCounts, row: number): number {
  // Rows below come in odd/even pairs, plus one more odd row when `row` is odd
  // in the code's counting (an even row in builders' terms).
  const pairsBelow = Math.floor(row / 2);
  const extraOddRow = row % 2;
  return (
    pairsBelow * (counts.dominoesPerOddRow + counts.dominoesPerEvenRow) +
    extraOddRow * counts.dominoesPerOddRow
  );
}

/** The row and place of the domino at a flat index. The index must be in range. */
export function rowAndPlaceOf(
  counts: HeckWallRowCounts,
  flatIndex: number,
): { row: number; place: number } {
  const pairSize = counts.dominoesPerOddRow + counts.dominoesPerEvenRow;
  // Which odd/even pair of rows it falls in, then which of the two.
  const pair = Math.floor(flatIndex / pairSize);
  const intoPair = flatIndex - pair * pairSize;
  return intoPair < counts.dominoesPerOddRow
    ? { row: 2 * pair, place: intoPair }
    : { row: 2 * pair + 1, place: intoPair - counts.dominoesPerOddRow };
}
