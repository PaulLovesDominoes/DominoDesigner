/**
 * Where every domino of a fall wall goes, and the shape of the walls: the pure
 * geometry, with nothing imported, so it runs the same in a unit test and in the
 * element's modeller.
 *
 * A fall wall is a narrow staircase. One row of dominoes stands at the back of
 * each tread, against the riser of the next stair, and one more row stands on
 * the floor in front of the first riser. Each row covers the bottom of the row
 * behind it, and the dominoes fall from the top, each row toppling the one
 * below. The top tread is a deeper **landing**, which holds the starter pattern
 * behind its row (not modeled here).
 *
 * One element is a whole assembly: `wallsWide` walls side by side and
 * `wallsHigh` stacked. A stacked wall starts one tread behind the last riser of
 * the wall below it, standing on that wall's landing, so the whole stack is one
 * unbroken staircase, and every row runs across all the walls side by side.
 *
 * Coordinates, all in mm, measured from the **walls' origin**: where the front
 * of the bottom walls' first riser meets the floor, at their left end.
 * - **x** runs across the walls, to the right.
 * - **y** runs back from the first riser, into the walls.
 * - **z** runs up from the floor.
 *
 * Terms, with R the rise, T the tread depth and S the stairs per wall:
 * - **Rows** are counted from the bottom, row 0 standing on the floor. Row r
 *   stands on the r-th tread of the whole stack, at height rR, with its back
 *   against the riser above it, at rT. The top row stands one tread back on the
 *   topmost landing, where the next riser would be.
 * - **Places** are counted from the left within a row, from 0.
 * - The **pitch** is the distance between neighbouring dominoes' centers in a
 *   row: a wall's width over the dominoes per wall, never less than a domino's
 *   width, since the dominoes stand shoulder to shoulder.
 */

/** Everything that decides a fall wall's layout. All lengths in mm. */
export interface FallWallLayoutSettings {
  /** The dominoes' length, which stands up. */
  dominoLength: number;
  /** The dominoes' width, which runs across the walls. */
  dominoWidth: number;
  /** The dominoes' thickness, which runs back into the walls. */
  dominoThickness: number;
  /** Walls side by side. At least one. */
  wallsWide: number;
  /** Walls stacked one on another. At least one. */
  wallsHigh: number;
  /** One wall's width across. */
  wallWidth: number;
  /** Stairs on one wall, the landing included. At least MIN_STAIRS. */
  stairs: number;
  /** Each riser's height. At least MIN_RISE_MM. */
  rise: number;
  /** Each tread's depth, front to back. At least a domino's thickness. */
  tread: number;
  /** The landing's depth, front to back. At least a tread's. */
  landingDepth: number;
  /** How many dominoes one wall holds across, which may be fractional. */
  dominoesPerWall: number;
}

/** A point on a wall's outline, seen from its left side. */
export interface WallProfilePoint {
  /** Back from the front of the wall's first riser. */
  y: number;
  /** Up from the bottom of the wall. */
  z: number;
}

export interface FallWallLayout {
  // ── The settings as laid out, after every limit is applied ──
  wallsWide: number;
  wallsHigh: number;
  stairs: number;
  rise: number;
  tread: number;
  landingDepth: number;
  dominoesPerWall: number;

  // ── The dominoes ──
  /** Center to center along a row. */
  pitch: number;
  dominoesPerRow: number;
  /** stairs × wallsHigh + 1, the floor row included. */
  rowCount: number;
  dominoCount: number;
  /** The x of the row's first domino's center. Every row is the same across. */
  firstCenterX: number;
  /** The x of the leftmost domino's left edge; negative when the row hangs past the walls. */
  dominoesLeft: number;
  /** The x of the rightmost domino's right edge. */
  dominoesRight: number;
  /** The top of the top row's dominoes. */
  dominoesTop: number;

  // ── The walls ──
  /** One wall's outline, seen from its left side, from its first riser's foot round. */
  wallProfile: WallProfilePoint[];
  /** How far one wall reaches back, from its first riser to the back of its landing. */
  wallDepth: number;

  // ── What the whole element covers on the floor ──
  /** Left of the walls' origin when the row hangs past the walls. */
  footprintMinX: number;
  footprintMaxX: number;
  /** The front of the floor row, a domino's thickness in front of the first riser. */
  footprintMinY: number;
  /** The back of the topmost walls' landing. */
  footprintMaxY: number;
}

/** The fewest stairs a wall can have: one ordinary stair, and the landing. */
export const MIN_STAIRS = 2;
/** The least a riser can rise, so the stairs always climb (mm). */
export const MIN_RISE_MM = 1;
/** How thick the landing is, top to bottom (mm). */
export const LANDING_THICKNESS_MM = 12.7;
/**
 * How far the wall's flat back stands behind the corners where the treads meet
 * the risers, measured square to the stairs' slope (mm).
 */
export const REAR_CLEARANCE_MM = 12.7;

/** A count kept a whole number, and at least `least`. */
const wholeAtLeast = (value: number, least: number) =>
  Math.max(least, Math.floor(Number.isFinite(value) ? value : least));

/** A length kept at least `least`. */
const atLeast = (value: number, least: number) =>
  Number.isFinite(value) ? Math.max(least, value) : least;

/**
 * The most dominoes a wall's width can hold at the given domino width: as many
 * as fit shoulder to shoulder, which is what keeps the pitch at least a domino's
 * width.
 */
export const mostDominoesPerWall = (wallWidth: number, dominoWidth: number) =>
  dominoWidth > 0 ? wallWidth / dominoWidth : 0;

/**
 * One wall's outline, seen from its left side (y back, z up), going round from
 * the foot of its first riser: up the stairs, across the landing, down its back
 * edge, along its underside, down the flat back parallel to the stairs, and
 * along the floor to the start.
 */
function wallProfileOf(stairs: number, rise: number, tread: number, landingDepth: number): WallProfilePoint[] {
  const points: WallProfilePoint[] = [{ y: 0, z: 0 }];
  // Up each riser and across each tread below the landing.
  for (let stair = 1; stair < stairs; stair++) {
    points.push({ y: (stair - 1) * tread, z: stair * rise });
    points.push({ y: stair * tread, z: stair * rise });
  }
  // Up the last riser, then across the landing to its back edge.
  const top = stairs * rise;
  const landingBack = (stairs - 1) * tread + landingDepth;
  points.push({ y: (stairs - 1) * tread, z: top });
  points.push({ y: landingBack, z: top });

  // The flat back is the line through the inner corners (y = kT, z = kR, on the
  // slope z = slope × y), moved down by REAR_CLEARANCE_MM measured square to
  // it: z = slope × y − rearDrop.
  const slope = rise / tread;
  const rearDrop = REAR_CLEARANCE_MM * Math.sqrt(1 + slope * slope);
  const rearYAt = (z: number) => (z + rearDrop) / slope;
  const rearZAtLandingBack = slope * landingBack - rearDrop;
  // The landing's underside, never below the floor on a very low wall.
  const underside = Math.max(0, top - LANDING_THICKNESS_MM);

  if (rearZAtLandingBack >= underside) {
    // The back meets the landing's underside short of its back edge: down the
    // back edge, then along the underside to it.
    points.push({ y: landingBack, z: underside });
    if (underside > 0) points.push({ y: rearYAt(underside), z: underside });
  } else if (rearZAtLandingBack > 0) {
    // The back meets the landing's back edge below its underside: down the back
    // edge to there.
    points.push({ y: landingBack, z: rearZAtLandingBack });
  }
  // Down the back to the floor, unless the back edge already reached it.
  if (rearZAtLandingBack > 0) points.push({ y: rearYAt(0), z: 0 });
  else points.push({ y: landingBack, z: 0 });
  return points;
}

/** Lays out a fall wall, applying every limit to its settings first. */
export function layoutFallWall(settings: FallWallLayoutSettings): FallWallLayout {
  // ── The settings, held to their limits ──
  const wallsWide = wholeAtLeast(settings.wallsWide, 1);
  const wallsHigh = wholeAtLeast(settings.wallsHigh, 1);
  const stairs = wholeAtLeast(settings.stairs, MIN_STAIRS);
  const rise = atLeast(settings.rise, MIN_RISE_MM);
  const tread = atLeast(settings.tread, settings.dominoThickness);
  const landingDepth = atLeast(settings.landingDepth, tread);
  const wallWidth = Math.max(0, settings.wallWidth);
  // At least one domino a wall, and no more than fit shoulder to shoulder.
  const dominoesPerWall = Math.min(
    atLeast(settings.dominoesPerWall, 1),
    Math.max(1, mostDominoesPerWall(wallWidth, settings.dominoWidth)),
  );

  // ── The dominoes across a row: centered on the walls ──
  const pitch = Math.max(wallWidth / dominoesPerWall, settings.dominoWidth);
  const dominoesPerRow = Math.max(1, Math.round(wallsWide * dominoesPerWall));
  const wallsWidth = wallsWide * wallWidth;
  const firstCenterX = wallsWidth / 2 - ((dominoesPerRow - 1) * pitch) / 2;
  const dominoesLeft = firstCenterX - settings.dominoWidth / 2;
  const dominoesRight = firstCenterX + (dominoesPerRow - 1) * pitch + settings.dominoWidth / 2;

  // ── The rows: one on each tread of the whole stack, and the floor ──
  const rowCount = stairs * wallsHigh + 1;
  const dominoesTop = (rowCount - 1) * rise + settings.dominoLength;

  // ── The walls ──
  const wallProfile = wallProfileOf(stairs, rise, tread, landingDepth);
  const wallDepth = (stairs - 1) * tread + landingDepth;

  return {
    wallsWide,
    wallsHigh,
    stairs,
    rise,
    tread,
    landingDepth,
    dominoesPerWall,
    pitch,
    dominoesPerRow,
    rowCount,
    dominoCount: rowCount * dominoesPerRow,
    firstCenterX,
    dominoesLeft,
    dominoesRight,
    dominoesTop,
    wallProfile,
    wallDepth,
    footprintMinX: Math.min(0, dominoesLeft),
    footprintMaxX: Math.max(wallsWidth, dominoesRight),
    footprintMinY: -settings.dominoThickness,
    // The topmost walls, moved back by every wall below them.
    footprintMaxY: (wallsHigh - 1) * stairs * tread + wallDepth,
  };
}

// ── Where things are ──

/** Where a stacked wall stands: moved back and up by every wall below it. */
export function wallOffset(layout: FallWallLayout, wallUp: number): { y: number; z: number } {
  return {
    y: wallUp * layout.stairs * layout.tread,
    z: wallUp * layout.stairs * layout.rise,
  };
}

/** The x of a domino's center, by its place in the row. */
export const dominoCenterX = (layout: FallWallLayout, place: number) =>
  layout.firstCenterX + place * layout.pitch;

/**
 * The y of a row's dominoes' centers: a domino's thickness in front of the
 * riser above its tread, which its back stands against.
 */
export const rowCenterY = (layout: FallWallLayout, row: number, dominoThickness: number) =>
  row * layout.tread - dominoThickness / 2;

/** The height of the tread a row stands on. */
export const rowFloorZ = (layout: FallWallLayout, row: number) => row * layout.rise;

// ── The flat index order, and the joins between walls ──
//
// The dominoes are stored row by row from the bottom, left to right within a
// row: flat index = row × dominoesPerRow + place.

/** The row and place of the domino at a flat index. The index must be in range. */
export function rowAndPlaceOf(layout: FallWallLayout, flatIndex: number): { row: number; place: number } {
  const row = Math.floor(flatIndex / layout.dominoesPerRow);
  return { row, place: flatIndex - row * layout.dominoesPerRow };
}

/**
 * Which of the stacked walls a row belongs to, counting up from 0. A wall's
 * rows run from the one on its first tread to the one on its landing; the floor
 * row goes with the bottom wall.
 */
export function wallUpOfRow(layout: FallWallLayout, row: number): number {
  if (row <= 0) return 0;
  return Math.min(layout.wallsHigh - 1, Math.floor((row - 1) / layout.stairs));
}

/**
 * Which of the walls side by side a place belongs to, counting from the left:
 * the wall its domino's center stands over. A domino hanging past the end
 * walls goes with the end wall.
 */
export function wallAcrossOfPlace(layout: FallWallLayout, place: number, wallWidth: number): number {
  if (wallWidth <= 0) return 0;
  const wall = Math.floor(dominoCenterX(layout, place) / wallWidth);
  return Math.min(layout.wallsWide - 1, Math.max(0, wall));
}

/** The first row of each stacked wall, bottom wall first. The bottom wall's is the floor row, 0. */
export function wallFirstRows(layout: FallWallLayout): number[] {
  const firstRows: number[] = [];
  // Each wall's rows start just above the landing row of the one below.
  for (let wall = 0; wall < layout.wallsHigh; wall++) firstRows.push(wall === 0 ? 0 : wall * layout.stairs + 1);
  return firstRows;
}

/**
 * The first place of each wall side by side, left wall first, the left wall's
 * being 0. A wall too narrow to have a domino's center over it gets none of its
 * own, and its start is the next wall's.
 */
export function wallFirstPlaces(layout: FallWallLayout, wallWidth: number): number[] {
  const firstPlaces: number[] = [0];
  let place = 0;
  // For each join, step along the row to the first domino past it.
  for (let wall = 1; wall < layout.wallsWide; wall++) {
    while (place < layout.dominoesPerRow && wallAcrossOfPlace(layout, place, wallWidth) < wall) place++;
    firstPlaces.push(place);
  }
  return firstPlaces;
}
