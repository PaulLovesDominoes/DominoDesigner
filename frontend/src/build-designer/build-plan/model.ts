import { readableTextColor, rgbBytesToHex } from "../../utils/color";
import { DEFAULT_DOMINO_COLOR, isHiddenColorId } from "../dominoes/object-model";
import { dominoFootprintFaces, newFaceHalfExtents, readFaceHalfExtents } from "../dominoes/faces";
import type { DominoHalfExtents } from "../dominoes/footprint";
import { useDominoDataStore } from "../dominoes/store";
import { compareColor, type InventoryEntry } from "../../domino-inventory/object-model";
import {
  getDominoRowCol,
  getGridBuildPlan,
  getLayoutMarkings,
  getNonGridBuildPlan,
} from "../object-types/registry";
import { footprintBounds } from "../../utils/orientedRect";
import type { DDObject } from "../object-types/registry";
import type { LayoutMarkings } from "../object-types/base";

/**
 * Turning a DDObject's dominoes into the one shape both printed build plans are
 * generated from.
 *
 * This is the only place that reads the domino columns, resolves colours, or
 * decides which way up the page is. Both documents work from what it produces,
 * so they can never disagree about a colour number or a row number.
 *
 * ---- Where the geometry comes from ----
 *
 * Nothing here reconstructs a grid. Two things the element type already
 * publishes answer two different questions, and keeping them apart is the point:
 *
 *   - dominoes/faces.ts's `dominoFootprintFaces` — where each domino is seen
 *     when it is colored, and how much room it owns there, in millimetres. For
 *     every element today that is where the type's own modeller put it plus the
 *     room the type gives it. That gives the printed picture its shape, at the
 *     true proportions the canvas draws — a field's cell is about twice as tall
 *     as it is wide, and nothing here computes that ratio; it falls out of the
 *     real measurements.
 *
 *   - `dominoRowCol` — what a domino is *called*. Row and column numbers on the
 *     page, where the division rules fall, and the order the sort plan walks in.
 *
 * An element type that lays its dominoes out in rings or a spiral needs no new
 * code here for the first of those: its modeller has already written the
 * positions, and each face's direction says which way the domino faces.
 */

/** One colour used somewhere in the element, as the legend lists it. */
export interface PlanColor {
  /**
   * What is printed inside each domino and beside the legend swatch.
   *
   * Unassigned is **0** and the real colours count up from 1, so the numbers a
   * builder reads are the colours they actually have to fetch. This is
   * deliberately not the same thing as the colour's position in `colors` — see
   * PlanDomino.colorIndex, which is.
   */
  number: number;
  /** The inventory entry's `colorName` (marked if it is in Other Dominoes), or "Unassigned". */
  name: string;
  hex: string;
  /** Black or white, whichever stays readable on `hex`. */
  textColor: string;
  count: number;
}

/** One domino, placed on the page and named. */
export interface PlanDomino {
  /**
   * Plan coordinates: row 0 is the TOP row (the BOTTOM one when
   * PlanModel.rowsCountUp), column 0 the LEFT one.
   */
  row: number;
  col: number;
  /**
   * Index into PlanModel.colors, or **-1** for a hidden domino — a gap.
   *
   * Kept separate from the printed `PlanColor.number` because the two stopped
   * agreeing when Unassigned took the number 0: as an index, 0 is a perfectly
   * ordinary colour, so it could no longer double as the "no domino here"
   * sentinel. -1 can never be a valid index, so it can.
   */
  colorIndex: number;
  /**
   * The room this domino owns, before it is turned: its top-left corner in
   * millimetres from the plan's top-left corner (y grows DOWN, as a page does),
   * and its size. For a domino square to the page, which is every one in a
   * field, this is exactly what is drawn.
   */
  x: number;
  y: number;
  w: number;
  h: number;
  /**
   * Which way the domino faces on the page: a unit vector along its thickness,
   * in the same y-down terms as `x`/`y`. (1, 0) for a domino square to the page.
   * The drawn footprint is the rectangle above turned to face this way about
   * (`pivotX`, `pivotY`).
   */
  directionX: number;
  directionY: number;
  /** Where the domino stands, which is the point it is turned about; same millimetres as `x`/`y`. */
  pivotX: number;
  pivotY: number;
}

/**
 * What a plan knows about an element whose dominoes don't stand in a grid on
 * the page (a circle field). Its type's `nonGridBuildPlan`, turned into plan
 * rows, columns and millimetres.
 */
export interface PlanNonGrid {
  /** How a row is cut into batches, in a few lowercase words. */
  batchRule: string;
  /**
   * Indexed by plan row: the plan columns where each of that row's batches
   * starts, in increasing order.
   */
  batchStartsByRow: number[][];
  /**
   * Present when the Layout may print one page per batch (a circle field's
   * quarters): what that option is called, and each page's name in batch order.
   */
  batchPages?: { optionLabel: string; names: readonly string[] };
  /** Lines the Layout draws under the dominoes, in the same y-down mm as `PlanDomino.x`/`y`. */
  guideLines: Array<{ x1: number; y1: number; x2: number; y2: number }>;
}

/**
 * Where the pieces of an element built as several joined together meet on the
 * page (a fall wall's walls): its type's `gridBuildPlan.sections`, turned into
 * plan rows and columns.
 */
export interface PlanSections {
  /** What one piece is called, in lowercase ("wall"), and the same word for several. */
  name: string;
  namePlural: string;
  /**
   * The plan row where each piece starts, in increasing order, beginning with
   * 0 and ending with `rows`. Every number between those two is a join.
   */
  rowBoundaries: number[];
  /** The same for the plan columns, ending with `cols`. */
  colBoundaries: number[];
}

export interface PlanModel {
  ddObjectName: string;
  dominoes: PlanDomino[];
  rows: number;
  cols: number;
  /** What a row is called on the page: "Row" for a grid, or the type's own word ("Circle"). */
  rowName: string;
  rowNamePlural: string;
  /** Present only for an element that isn't a grid on the page. */
  nonGrid?: PlanNonGrid;
  /**
   * Whether plan row 0 is the bottom row rather than the top one (a heck wall,
   * built from the bottom up). It still prints at the bottom of the page, so
   * the Layout's pages, rules and edges must not assume row 0 is at the top.
   */
  rowsCountUp: boolean;
  /**
   * Whether a column is a place along its row rather than a straight line
   * across the rows (a heck wall's bricklike rows), so the Layout draws no
   * column rules and may cut a page between any two columns.
   */
  staggeredColumns: boolean;
  /**
   * How the rows and columns are numbered, in a sentence or two, for an element
   * whose numbering isn't simply from the upper left. Absent for a field.
   */
  numberingExplanation?: string;
  /**
   * Present only for an element built in sections. Its joins then take the
   * place of the Layout's division settings, and split the Sort Plan's rows
   * into batches.
   */
  sections?: PlanSections;
  /** Distances for the builder to mark out, when the element gives any. */
  markings?: LayoutMarkings;
  /** The whole element's printed size, in millimetres at 1:1. */
  widthMm: number;
  heightMm: number;
  /** Indexed by `PlanDomino.colorIndex`. Unassigned, when present, is first. */
  colors: PlanColor[];
  /** Dominoes that will actually be set up — hidden ones excluded. */
  totalDominoes: number;
  skipCount: number;
}

/** The legend name for a domino with no colour chosen, and for a deleted one. */
const UNASSIGNED_NAME = "Unassigned";

/**
 * Derived from the colour an unpainted domino actually renders as, the same way
 * domino-coloring/dominoSwatches.ts derives its Unassigned swatch — so the plan, the
 * swatch panel and the build plane cannot drift apart.
 */
const UNASSIGNED_HEX = rgbBytesToHex(DEFAULT_DOMINO_COLOR);

/** The key used for unassigned dominoes in the tally below. */
const UNASSIGNED_KEY = 0;

/**
 * An inventory color's name in the legend. A color in Other Dominoes says so,
 * since the builder may not have those dominoes to fetch.
 */
const legendName = (entry: InventoryEntry): string =>
  entry.inOtherDominoes ? `${entry.colorName} (Other)` : entry.colorName;

/**
 * The row (or column) number where each section starts, in increasing order,
 * beginning with 0 and ending with `total`, the number of rows (or columns).
 */
function boundaryList(starts: readonly number[], total: number): number[] {
  const joins = starts.filter((start) => start > 0 && start < total);
  return [0, ...[...new Set(joins)].sort((a, b) => a - b), total];
}

/**
 * Builds the plan model, or returns null when this DDObject cannot produce one —
 * its type does not name its dominoes by row and column, or it has no dominoes.
 * The build plane is excluded by exactly that test, rather than by naming it.
 */
export function buildPlanModel(
  ddObject: DDObject,
  inventoryEntries: readonly InventoryEntry[],
): PlanModel | null {
  const rowColOf = getDominoRowCol(ddObject);
  if (!rowColOf) return null;

  const data = useDominoDataStore.getState().get(ddObject.id);
  if (!data || data.count === 0) return null;

  // Each domino's face plus the room its element gives it: the raw room, never
  // the Expand toggle's, since a printed plan can't depend on a view aid.
  const faces = dominoFootprintFaces(ddObject, data);

  // Look up by inventoryNumber across *every* entry, active or not: an inventory
  // colour can be deactivated while dominoes still carry it, and the canvas goes
  // on drawing those dominoes in it (colorLookupStore builds its table from all
  // entries too). The plan must show what the build plane shows.
  const entryByInventoryNumber = new Map<number, InventoryEntry>();
  for (const entry of inventoryEntries) entryByInventoryNumber.set(entry.inventoryNumber, entry);

  // First pass: name every domino, tally the colours, and measure the element.
  // The tally is keyed by inventoryNumber, with 0 standing for "no colour" — which
  // covers both an unpainted domino and one whose number is no inventory entry
  // at all, since `rgbById` misses in exactly the same way and both draw in
  // DEFAULT_DOMINO_COLOR. (A deleted color moves to Other Dominoes, and is
  // removed from there only once no stored build uses it, so only a build
  // stored before that rule holds such a number.)
  interface Placed {
    row: number;
    col: number;
    colorKey: number;
    hidden: boolean;
    centerX: number;
    centerY: number;
    directionX: number;
    directionY: number;
    /** How far its face reaches on each side, in its own terms. */
    half: DominoHalfExtents;
  }

  const placed: Placed[] = [];
  const tally = new Map<number, { hex: string; name: string; count: number }>();

  let minRow = Infinity;
  let maxRow = -Infinity;
  let minCol = Infinity;
  let maxCol = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let skipCount = 0;

  for (let i = 0; i < data.count; i++) {
    const { row, col } = rowColOf(i);
    const storedColorId = data.colorIds[i];
    const hidden = isHiddenColorId(storedColorId);

    let colorKey = UNASSIGNED_KEY;
    if (hidden) {
      skipCount++;
    } else {
      const entry = entryByInventoryNumber.get(storedColorId);
      colorKey = entry ? entry.inventoryNumber : UNASSIGNED_KEY;
      const existing = tally.get(colorKey);
      if (existing) {
        existing.count++;
      } else {
        tally.set(colorKey, {
          hex: entry ? entry.color : UNASSIGNED_HEX,
          name: entry ? legendName(entry) : UNASSIGNED_NAME,
          count: 1,
        });
      }
    }

    const centerX = faces.centers[2 * i];
    const centerY = faces.centers[2 * i + 1];
    const directionX = faces.directions[2 * i];
    const directionY = faces.directions[2 * i + 1];
    const half = readFaceHalfExtents(faces, i, newFaceHalfExtents());

    placed.push({ row, col, colorKey, hidden, centerX, centerY, directionX, directionY, half });

    if (row < minRow) minRow = row;
    if (row > maxRow) maxRow = row;
    if (col < minCol) minCol = col;
    if (col > maxCol) maxCol = col;
    // The element's printed extent takes in each domino as it is actually
    // turned, so a turned corner never hangs off the drawing.
    const footprint = footprintBounds(centerX, centerY, directionX, directionY, half);
    if (footprint.minX < minX) minX = footprint.minX;
    if (footprint.maxX > maxX) maxX = footprint.maxX;
    if (footprint.minY < minY) minY = footprint.minY;
    if (footprint.maxY > maxY) maxY = footprint.maxY;
  }

  // Real colours are ordered by the inventory's own "sort by color" — the same
  // comparator the inventory table's Color column uses, reused rather than
  // reimplemented, so the two orderings can never diverge.
  //
  // Unassigned is pulled out and put first, numbered 0, so the numbers a builder
  // has to go and fetch start at 1. Left in the sort it would land somewhere
  // among the greys and push a real colour's number up by one. When there is
  // nothing unassigned it is simply absent, and the numbering starts at 1 with
  // no gap.
  const unassigned = tally.get(UNASSIGNED_KEY);
  const realColors = [...tally.entries()]
    .filter(([key]) => key !== UNASSIGNED_KEY)
    .sort((a, b) => compareColor(a[1].hex, b[1].hex));

  const ordered = unassigned
    ? ([[UNASSIGNED_KEY, unassigned], ...realColors] as typeof realColors)
    : realColors;

  const colors: PlanColor[] = ordered.map(([key, value], index) => ({
    // The printed number and the position in this array are different things:
    // Unassigned prints as 0 while sitting at index 0, so every real colour's
    // number is its index, not its index plus one.
    number: key === UNASSIGNED_KEY ? 0 : (unassigned ? index : index + 1),
    name: value.name,
    hex: value.hex,
    textColor: readableTextColor(value.hex),
    count: value.count,
  }));

  const indexByColorKey = new Map<number, number>();
  ordered.forEach(([key], index) => indexByColorKey.set(key, index));

  // An element that counts its rows from the bottom, or staggers its columns,
  // says so (a heck wall).
  const gridSource = getGridBuildPlan(ddObject);
  const rowsCountUp = gridSource?.rowsCountUp ?? false;

  // Second pass: place each domino on the page.
  //
  // Two flips happen here and nowhere else, and getting either backwards mirrors
  // both documents:
  //
  //   - Rows. A fieldElement's row 0 is its *bottom* row, so the visual top row
  //     is the highest row number. Plan row 0 is the top one, which is what the
  //     user counts from when reading "Rows 1-10" off a page header. (A circle
  //     field numbers its rows downward from the innermost circle so that this
  //     same flip puts the innermost circle first, the order it is built in.)
  //     An element whose rows count up skips this flip: a heck wall is built
  //     from the bottom row up, so that is its row 1.
  //   - Y. The build plane's Y grows upwards; a printed page's grows downwards.
  //     That includes the direction's y: a domino facing up the build plane
  //     faces up the page, which is towards smaller page y. This one is never
  //     skipped, so the bottom row always prints at the bottom of the page.
  //
  // The unturned rectangle keeps its "up" side towards the top of the page, and
  // turning it to the page direction about the domino's center carries that
  // side round to where the footprint's "up" side really is, so the flip needs
  // no special handling for a turned domino.
  const dominoes: PlanDomino[] = placed.map((p) => ({
    row: rowsCountUp ? p.row - minRow : maxRow - p.row,
    col: p.col - minCol,
    colorIndex: p.hidden ? -1 : (indexByColorKey.get(p.colorKey) ?? -1),
    x: p.centerX - p.half.left - minX,
    y: maxY - (p.centerY + p.half.up),
    w: p.half.left + p.half.right,
    h: p.half.down + p.half.up,
    directionX: p.directionX,
    directionY: -p.directionY,
    pivotX: p.centerX - minX,
    pivotY: maxY - p.centerY,
  }));

  const rowCount = maxRow - minRow + 1;

  // An element that isn't a grid on the page says how its rows are batched and
  // what lines to draw. Its answers are in its own rows, columns and y-up
  // millimetres, so they go through the same flips as the dominoes above.
  const nonGridSource = getNonGridBuildPlan(ddObject);
  let nonGrid: PlanNonGrid | undefined;
  if (nonGridSource) {
    const batchStartsByRow: number[][] = [];
    // Each plan row's batches, asked of the element by its own row number.
    for (let planRow = 0; planRow < rowCount; planRow++) {
      const elementRow = maxRow - planRow;
      batchStartsByRow.push(nonGridSource.batchStartColumns(elementRow).map((col) => col - minCol));
    }
    nonGrid = {
      batchRule: nonGridSource.batchRule,
      batchStartsByRow,
      batchPages: nonGridSource.batchPages,
      guideLines: nonGridSource.layoutGuideLines().map((line) => ({
        x1: line.from.x - minX,
        y1: maxY - line.from.y,
        x2: line.to.x - minX,
        y2: maxY - line.to.y,
      })),
    };
  }

  const colCount = maxCol - minCol + 1;

  // Where each section starts, in plan rows and columns. The element gives its
  // own row numbers, counted up from the bottom, so when the plan's rows count
  // down from the top they are turned over as the dominoes' were above. The +1
  // is because a join lies between two rows: the row just below element row s's
  // join is element row s - 1, which is plan row maxRow - s + 1.
  const sectionSource = gridSource?.sections;
  let sections: PlanSections | undefined;
  if (sectionSource) {
    const rowBoundaries = sectionSource.firstRows.map((firstRow) =>
      rowsCountUp ? firstRow - minRow : maxRow - firstRow + 1,
    );
    const colBoundaries = sectionSource.firstColumns.map((firstColumn) => firstColumn - minCol);
    sections = {
      name: sectionSource.name,
      namePlural: sectionSource.namePlural,
      rowBoundaries: boundaryList(rowBoundaries, rowCount),
      colBoundaries: boundaryList(colBoundaries, colCount),
    };
  }

  return {
    ddObjectName: ddObject.name,
    dominoes,
    rows: rowCount,
    cols: colCount,
    rowName: nonGridSource?.rowName ?? "Row",
    rowNamePlural: nonGridSource?.rowNamePlural ?? "Rows",
    nonGrid,
    rowsCountUp,
    staggeredColumns: gridSource?.staggeredColumns ?? false,
    numberingExplanation: nonGridSource?.numberingExplanation ?? gridSource?.numberingExplanation,
    sections,
    markings: getLayoutMarkings(ddObject),
    widthMm: maxX - minX,
    heightMm: maxY - minY,
    colors,
    totalDominoes: data.count - skipCount,
    skipCount,
  };
}