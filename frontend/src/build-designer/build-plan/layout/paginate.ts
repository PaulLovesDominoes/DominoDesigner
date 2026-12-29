import type { PlanDomino, PlanModel, PlanNonGrid } from "../model";
import { pageGeometry, type PageGeometry } from "../paper";
import type { LayoutPlanOptions, PageBreakRule } from "./object-model";

/**
 * Working out how much of the field goes on one sheet, and where the thick and
 * thin division rules fall.
 *
 * Everything here is pure arithmetic over the plan model — no markup. That is
 * the seam a PDF backend would slot into later: it would consume exactly what
 * this produces and sit beside emitHtml.ts, with nothing in this file changing.
 *
 * ---- Legibility drives capacity, not the other way round ----
 *
 * The number inside each domino is how a builder tells two near-identical
 * colours apart while sorting and checking, so it is never dropped and never
 * shrunk past reading size. That makes the smallest readable cell the *input* to
 * how many dominoes fit on a page, rather than something sacrificed to fit more
 * on. In Auto mode that is the whole calculation. In Manual mode, and for a page
 * count typed into Fit to Pages, the user's counts win and we say so when the
 * result would be too small, rather than silently overriding them.
 */

/** Smallest number height that still reads reliably in print — about 7.4pt. */
const MIN_NUMBER_FONT_MM = 2.6;

/** Roughly how wide a digit is relative to its height, in a normal UI font. */
const DIGIT_ASPECT = 0.62;

/** Clear space kept either side of the number inside its domino. */
const NUMBER_PADDING_MM = 0.5;

/** Room reserved at the top of each page for its header line. */
export const HEADER_HEIGHT_MM = 8;

/**
 * How large a domino's shorter side is ever printed: its width on a field,
 * where a cell is taller than it is wide, and its height on a heck wall, where
 * the dominoes lie on their sides.
 *
 * Without a ceiling, a small field on a big sheet grows until it fills the page:
 * a 10 x 5 field on Letter came out at 19.6mm per domino, a handful of giant
 * squares with nothing gained. The cap applies in every pagination mode.
 */
const MAX_CELL_SIZE_MM = 8;

/**
 * The most of a cell's height its number may take up. On a field the cell's
 * width is always what limits the number; on a heck wall, whose cells are
 * wider than they are tall, it is this.
 */
const NUMBER_HEIGHT_SHARE = 0.7;

/**
 * Room left round the grid for the page-edge rules.
 *
 * An SVG stroke straddles the line it is drawn on, so an edge rule centered on
 * the boundary loses its outer half to the edge of the drawing. Half the
 * heaviest rule is exactly what it needs on each side.
 */
export const EDGE_BLEED_MM = 0.6;

/** Slack for the "how many fit" divisions — see `fitsAt` for why it is needed. */
const FIT_EPS = 1e-6;

/** The size of the row and column numbers printed round a grid page. */
export const AXIS_NUMBER_FONT_MM = MIN_NUMBER_FONT_MM;

/**
 * Space on each side of those numbers, across their strip. More than half the
 * heaviest edge rule, which reaches into the strip.
 */
export const AXIS_STRIP_PADDING_MM = 0.8;

/** How much of the top edge a column number takes up. */
export function axisNumberLengthMm(printedNumber: number): number {
  return String(printedNumber).length * AXIS_NUMBER_FONT_MM * DIGIT_ASPECT;
}

/**
 * The strips kept for numbers beside a page's drawing: one down its left or
 * right side, and one along its top or bottom. A grid page has its row
 * numbers on the left and its column numbers on top; a batch page (a circle
 * field's quarter) puts its row numbers along its two straight sides,
 * wherever those are. Both are nothing when there are no numbers to print.
 */
export interface AxisStrips {
  /** The width of the strip down the left or right side. */
  leftRightMm: number;
  /** The height of the strip along the top or bottom. */
  topBottomMm: number;
}

const NO_STRIPS: AxisStrips = { leftRightMm: 0, topBottomMm: 0 };

/** The strips for numbers up to `highestNumber`, or none when the option is off. */
function stripsFor(options: LayoutPlanOptions, highestNumber: number): AxisStrips {
  if (!options.numberRowsAndColumns) return NO_STRIPS;
  return {
    // As wide as the highest number.
    leftRightMm: axisNumberLengthMm(highestNumber) + 2 * AXIS_STRIP_PADDING_MM,
    topBottomMm: AXIS_NUMBER_FONT_MM + 2 * AXIS_STRIP_PADDING_MM,
  };
}

/**
 * Where each plan row and column sits, measured off the dominoes themselves
 * rather than assumed to be a regular grid.
 *
 * A field is regular, so every column comes out the same width — but taking the
 * measurements means a ragged element type (some rows shorter than others) still
 * paginates and draws correctly, and nothing here has to know which it is
 * looking at.
 */
export interface Tracks {
  /** Millimetres, model space. Indexed by plan column. */
  colStartMm: Float64Array;
  colEndMm: Float64Array;
  /**
   * Indexed by plan row. Rows run down the page as their numbers grow, except
   * for an element whose rows count up (PlanModel.rowsCountUp), where they run
   * up it.
   */
  rowStartMm: Float64Array;
  rowEndMm: Float64Array;
  /**
   * How far each column starts from the one before it (the largest such step),
   * and how much further than that one column reaches. A field's columns tile
   * edge to edge, so its overhang is nothing; a heck wall's staggered columns
   * each take in dominoes from two rows half a step apart, so they overlap by
   * the stagger. Either way, n columns side by side span at most
   * n × advance + overhang, which is what capacity is worked out from.
   */
  colAdvanceMm: number;
  colOverhangMm: number;
  /** The same for rows. */
  rowAdvanceMm: number;
  rowOverhangMm: number;
  /**
   * The largest room any one domino takes up on the page: what its number has
   * to fit in, and what the size limits apply to. The same as a column's width
   * and a row's height for a field, but narrower than a staggered column.
   */
  dominoWidthMm: number;
  dominoHeightMm: number;
}

/**
 * How far each track (a column, or a row) starts from the one before it, and how
 * much further than that the widest one reaches. See Tracks.colAdvanceMm.
 * Tracks holding no domino are skipped, having no start of their own. Steps are
 * measured either way, since an element's rows may run up the page.
 */
function advanceAndOverhang(
  startsMm: Float64Array,
  endsMm: Float64Array,
): { advanceMm: number; overhangMm: number } {
  let widestMm = 0;
  let advanceMm = 0;
  let previousStartMm: number | undefined;
  // Every track holding dominoes, in order.
  for (let index = 0; index < startsMm.length; index++) {
    if (!Number.isFinite(startsMm[index])) continue;
    widestMm = Math.max(widestMm, endsMm[index] - startsMm[index]);
    if (previousStartMm !== undefined) {
      advanceMm = Math.max(advanceMm, Math.abs(startsMm[index] - previousStartMm));
    }
    previousStartMm = startsMm[index];
  }
  // A single track, or tracks all starting in one place, step by their width.
  if (advanceMm <= 0) return { advanceMm: widestMm, overhangMm: 0 };
  return { advanceMm, overhangMm: Math.max(0, widestMm - advanceMm) };
}

function measureTracks(model: PlanModel): Tracks {
  const colStartMm = new Float64Array(model.cols).fill(Infinity);
  const colEndMm = new Float64Array(model.cols).fill(-Infinity);
  const rowStartMm = new Float64Array(model.rows).fill(Infinity);
  const rowEndMm = new Float64Array(model.rows).fill(-Infinity);
  let dominoWidthMm = 0;
  let dominoHeightMm = 0;

  // Every domino widens its column and row to take it in.
  for (const domino of model.dominoes) {
    if (domino.x < colStartMm[domino.col]) colStartMm[domino.col] = domino.x;
    if (domino.x + domino.w > colEndMm[domino.col]) {
      colEndMm[domino.col] = domino.x + domino.w;
    }
    if (domino.y < rowStartMm[domino.row]) rowStartMm[domino.row] = domino.y;
    if (domino.y + domino.h > rowEndMm[domino.row]) {
      rowEndMm[domino.row] = domino.y + domino.h;
    }
    dominoWidthMm = Math.max(dominoWidthMm, domino.w);
    dominoHeightMm = Math.max(dominoHeightMm, domino.h);
  }

  // Measured before the empty tracks below are given a start, which they
  // don't really have.
  const columns = advanceAndOverhang(colStartMm, colEndMm);
  const rows = advanceAndOverhang(rowStartMm, rowEndMm);

  // A row or column with no dominoes in it at all would still be spanned by the
  // page it falls in, so give it zero width rather than leaving it infinite.
  for (let col = 0; col < model.cols; col++) {
    if (!Number.isFinite(colStartMm[col])) {
      colStartMm[col] = 0;
      colEndMm[col] = 0;
    }
  }
  for (let row = 0; row < model.rows; row++) {
    if (!Number.isFinite(rowStartMm[row])) {
      rowStartMm[row] = 0;
      rowEndMm[row] = 0;
    }
  }

  return {
    colStartMm,
    colEndMm,
    rowStartMm,
    rowEndMm,
    colAdvanceMm: columns.advanceMm,
    colOverhangMm: columns.overhangMm,
    rowAdvanceMm: rows.advanceMm,
    rowOverhangMm: rows.overhangMm,
    dominoWidthMm,
    dominoHeightMm,
  };
}

/**
 * Where a page may end along one axis (rows, or columns): after every `step`
 * rows or columns, or only at the row or column numbers in `boundaries`, which
 * are the joins of an element built in sections (PlanSections).
 */
type PageBreaks = { step: number } | { boundaries: readonly number[] };

/** How many dominoes a page boundary must be a multiple of. */
function breakStep(rule: PageBreakRule, major: number, minor: number): number {
  if (rule === "Any") return 1;
  const step = rule === "Major" ? major : Math.min(major, minor);
  return step >= 1 ? Math.floor(step) : 1;
}

/**
 * Where a page may end down the rows. An element built in sections ends its
 * pages at the joins, unless the user lets them end anywhere; it has no minor
 * divisions, so "Major or minor" means the joins too.
 */
function rowBreaks(model: PlanModel, options: LayoutPlanOptions): PageBreaks {
  if (model.sections && options.rowBreak !== "Any") {
    return { boundaries: model.sections.rowBoundaries };
  }
  return { step: breakStep(options.rowBreak, options.majorRows, options.minorRows) };
}

/**
 * Where a page may end across the columns. Staggered columns have no divisions
 * (their rules would cut through every other row), so a page may end after any
 * column. Otherwise as rowBreaks.
 */
function columnBreaks(model: PlanModel, options: LayoutPlanOptions): PageBreaks {
  if (model.staggeredColumns) return { step: 1 };
  if (model.sections && options.colBreak !== "Any") {
    return { boundaries: model.sections.colBoundaries };
  }
  return { step: breakStep(options.colBreak, options.majorCols, options.minorCols) };
}

/**
 * The pages for an element whose pages end only at its joins: each page runs
 * to the farthest join that leaves it no more than `perPage` long. A section
 * longer than that gets a page to itself, oversized, so the loop always moves
 * on.
 */
function cutsAtBoundaries(
  total: number,
  perPage: number,
  boundaries: readonly number[],
): Array<[number, number]> {
  const cuts: Array<[number, number]> = [];
  let start = 0;
  // One page per pass, until the last one reaches the end.
  while (start < total) {
    // At least to the next join, so the page is never empty...
    let end = boundaries.find((boundary) => boundary > start) ?? total;
    // ...and on to the farthest join that still fits.
    for (const boundary of boundaries) {
      if (boundary > end && boundary - start <= perPage) end = boundary;
    }
    cuts.push([start, end]);
    start = end;
  }
  return cuts;
}

/**
 * How many dominoes a page holds, given how many fit and how many exist.
 *
 * Rounded **down** to a whole division so a page never cuts one in half, unless
 * the whole element fits, in which case it takes all of it. With pages ending
 * at joins, the pages differ in length, and this is the longest of them.
 */
function perPageDown(fits: number, total: number, breaks: PageBreaks): number {
  if (fits >= total) return total;
  if ("boundaries" in breaks) {
    const cuts = cutsAtBoundaries(total, fits, breaks.boundaries);
    return Math.max(...cuts.map(([start, end]) => end - start));
  }
  return Math.max(breaks.step, Math.floor(fits / breaks.step) * breaks.step);
}

/**
 * The other direction: the fewest dominoes a page may hold and still cover
 * `total` in `pageCount` pages, rounded up to a whole division. Used when the
 * page count is already decided and the question is how small the pages may
 * be — rounding down there would let an extra page appear.
 */
function perPageUp(pageCount: number, total: number, breaks: PageBreaks): number {
  const needed = Math.ceil(total / Math.max(1, pageCount));
  if (needed >= total) return total;
  if ("boundaries" in breaks) {
    // The joins are uneven, so there is no division to round to: try each
    // page length in turn, from the shortest that could possibly do.
    for (let perPage = needed; perPage < total; perPage++) {
      if (cutsAtBoundaries(total, perPage, breaks.boundaries).length <= pageCount) return perPage;
    }
    return total;
  }
  return Math.max(breaks.step, Math.ceil(needed / breaks.step) * breaks.step);
}

/** How many pages `total` dominoes take when each page holds as many of them as fit. */
function pageCountAt(fits: number, total: number, breaks: PageBreaks): number {
  return pageCuts(total, perPageDown(fits, total, breaks), breaks).length;
}

/**
 * Splits `total` dominoes into page-sized runs, each a whole number of divisions
 * so a page never cuts one in half.
 *
 * `Math.max(step, ...)` is what keeps this making progress when a division is
 * wider than a page will hold: such a page carries one oversized division rather
 * than the loop taking zero columns forever.
 */
function pageCuts(total: number, perPage: number, breaks: PageBreaks): Array<[number, number]> {
  // Never split what already fits. Without this, rounding down to a whole
  // division would cut a field of 55 columns into 40 + 15 even after the
  // capacity above worked out that all 55 fit on the sheet.
  if (perPage >= total) return [[0, total]];
  if ("boundaries" in breaks) return cutsAtBoundaries(total, perPage, breaks.boundaries);

  const { step } = breaks;
  const take = Math.max(step, Math.floor(perPage / step) * step);
  const cuts: Array<[number, number]> = [];
  for (let start = 0; start < total; start += take) {
    cuts.push([start, Math.min(start + take, total)]);
  }
  return cuts;
}

/** The number's size: sized to the number, then held back by the cell it has to sit in. */
function numberFontFor(cellWidthMm: number, cellHeightMm: number, digits: number): number {
  return Math.min(
    cellHeightMm * NUMBER_HEIGHT_SHARE,
    Math.max(0, cellWidthMm - 2 * NUMBER_PADDING_MM) / (digits * DIGIT_ASPECT),
  );
}

/**
 * How big the numbers inside the dominoes are: how many digits the highest
 * takes, and so the narrowest a cell may be and still show it readably.
 * Unassigned prints as 0 and the rest count from 1, so the highest number is
 * one less than the colour count whenever Unassigned is present.
 */
function numberSizing(model: PlanModel): { digits: number; minCellWidthMm: number } {
  const highestNumber = model.colors.reduce((n, color) => Math.max(n, color.number), 0);
  const digits = String(Math.max(1, highestNumber)).length;
  return { digits, minCellWidthMm: digits * MIN_NUMBER_FONT_MM * DIGIT_ASPECT + 2 * NUMBER_PADDING_MM };
}

/** A rectangle of the drawing, in plan millimetres before scaling. */
export interface PlanWindow {
  originXMm: number;
  originYMm: number;
  widthMm: number;
  heightMm: number;
}

/**
 * Which of its row's batches a domino is in: the last batch starting at or
 * before its column.
 */
export function dominoBatch(nonGrid: PlanNonGrid, domino: PlanDomino): number {
  const starts = nonGrid.batchStartsByRow[domino.row] ?? [0];
  let batch = 0;
  // Each later batch start, moving on while the domino is at or past it.
  for (let index = 1; index < starts.length; index++) {
    if (starts[index] <= domino.col) batch = index;
  }
  return batch;
}

/**
 * The rectangle round a domino as it is drawn, turned about where it stands.
 * Turning an offset (a, b) to face (dx, dy) gives (a·dx − b·dy, a·dy + b·dx).
 */
function drawnDominoWindow(domino: PlanDomino): PlanWindow {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  // Each of its four corners, turned.
  for (const cornerX of [domino.x, domino.x + domino.w]) {
    for (const cornerY of [domino.y, domino.y + domino.h]) {
      const offsetX = cornerX - domino.pivotX;
      const offsetY = cornerY - domino.pivotY;
      const x = domino.pivotX + offsetX * domino.directionX - offsetY * domino.directionY;
      const y = domino.pivotY + offsetX * domino.directionY + offsetY * domino.directionX;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  return { originXMm: minX, originYMm: minY, widthMm: maxX - minX, heightMm: maxY - minY };
}

/** One page of an element that isn't a grid: the whole of it, or one batch. */
interface NonGridPage {
  /** The batch it holds, or undefined for the whole element. */
  batch?: number;
  window: PlanWindow;
  /** The plan rows it holds dominoes of, `start` inclusive and `end` exclusive. */
  rowStart: number;
  rowEnd: number;
}

/**
 * The pages of an element that can print a page per batch, one per batch with
 * any dominoes, each framed round its own dominoes as drawn.
 */
function batchPagesOf(model: PlanModel, nonGrid: PlanNonGrid, pageCount: number): NonGridPage[] {
  const pages = Array.from({ length: pageCount }, () => ({
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
    rowStart: Infinity,
    rowEnd: -Infinity,
  }));
  // Every domino widens its batch's page to take it in.
  for (const domino of model.dominoes) {
    const page = pages[Math.min(dominoBatch(nonGrid, domino), pageCount - 1)];
    const drawn = drawnDominoWindow(domino);
    page.minX = Math.min(page.minX, drawn.originXMm);
    page.maxX = Math.max(page.maxX, drawn.originXMm + drawn.widthMm);
    page.minY = Math.min(page.minY, drawn.originYMm);
    page.maxY = Math.max(page.maxY, drawn.originYMm + drawn.heightMm);
    page.rowStart = Math.min(page.rowStart, domino.row);
    page.rowEnd = Math.max(page.rowEnd, domino.row + 1);
  }
  return pages.flatMap((page, batch) =>
    Number.isFinite(page.minX)
      ? [
          {
            batch,
            window: {
              originXMm: page.minX,
              originYMm: page.minY,
              widthMm: page.maxX - page.minX,
              heightMm: page.maxY - page.minY,
            },
            rowStart: page.rowStart,
            rowEnd: page.rowEnd,
          },
        ]
      : [],
  );
}

/**
 * The capacity of an element that isn't a grid, whose pages show `windows` of
 * it: scaled down until the largest fits its page, and never up past
 * MAX_CELL_SIZE_MM, as for a grid. One scale for every page, so batch pages
 * laid side by side tile.
 *
 * There are no tracks to measure a cell from (a circle field's "columns" are
 * places round each circle, and run all over the drawing), so the cell is one
 * domino's own room, which is the same for every domino of an element. The
 * user's page settings can't make it any bigger, so the warning suggests a
 * bigger sheet instead.
 */
function nonGridCapacity(
  model: PlanModel,
  windows: readonly PlanWindow[],
  gridWidthMm: number,
  gridHeightMm: number,
  onWhat: string,
): LayoutCapacity {
  const { digits, minCellWidthMm } = numberSizing(model);
  const dominoWidthMm = model.dominoes[0]?.w ?? 0;
  const dominoHeightMm = model.dominoes[0]?.h ?? 0;
  // The largest scale at which every window fits the page both ways.
  let fitScale = Infinity;
  for (const window of windows) {
    if (window.widthMm > 0) fitScale = Math.min(fitScale, gridWidthMm / window.widthMm);
    if (window.heightMm > 0) fitScale = Math.min(fitScale, gridHeightMm / window.heightMm);
  }
  if (!Number.isFinite(fitScale)) fitScale = 1;
  const shorterSideMm = Math.min(dominoWidthMm, dominoHeightMm);
  const scale = shorterSideMm > 0 ? Math.min(fitScale, MAX_CELL_SIZE_MM / shorterSideMm) : fitScale;

  const cellWidthMm = dominoWidthMm * scale;
  const cellHeightMm = dominoHeightMm * scale;
  const legibilityWarning =
    cellWidthMm < minCellWidthMm - 1e-6
      ? `${onWhat}, each domino prints ${cellWidthMm.toFixed(1)}mm wide and its number ` +
        `will be too small to read. A larger paper size will help.`
      : null;

  return {
    scale,
    cellWidthMm,
    cellHeightMm,
    numberFontMm: numberFontFor(cellWidthMm, cellHeightMm, digits),
    colsPerPage: model.cols,
    rowsPerPage: model.rows,
    minCellWidthMm,
    legibilityWarning,
  };
}

/** What an element that isn't a grid prints as: its capacity, number strips and pages. */
interface NonGridLayout {
  capacity: LayoutCapacity;
  strips: AxisStrips;
  pages: NonGridPage[];
}

/**
 * How an element that isn't a grid is printed: whole on one page, or on a page
 * per batch where its type allows (a circle field's quarters). Automatic takes
 * one page while its numbers are readable there, and the batch pages
 * otherwise. Only batch pages get row numbers: a whole page has no straight
 * edge to put them along.
 */
function resolveNonGridLayout(model: PlanModel, options: LayoutPlanOptions): NonGridLayout {
  const geometry = pageGeometry(options.paper, options.orientation);
  const nonGrid = model.nonGrid!;
  // The room the drawing has on a page, less the strips it keeps.
  const roomFor = (strips: AxisStrips) => ({
    widthMm: geometry.printableWidthMm - 2 * EDGE_BLEED_MM - strips.leftRightMm,
    heightMm: geometry.printableHeightMm - HEADER_HEIGHT_MM - 2 * EDGE_BLEED_MM - strips.topBottomMm,
  });

  const wholeWindow: PlanWindow = {
    originXMm: 0,
    originYMm: 0,
    widthMm: model.widthMm,
    heightMm: model.heightMm,
  };
  const wholeRoom = roomFor(NO_STRIPS);
  const whole: NonGridLayout = {
    capacity: nonGridCapacity(model, [wholeWindow], wholeRoom.widthMm, wholeRoom.heightMm, "On one page"),
    strips: NO_STRIPS,
    pages: [{ window: wholeWindow, rowStart: 0, rowEnd: model.rows }],
  };

  const pageNames = nonGrid.batchPages?.names;
  if (!pageNames || pageNames.length < 2 || options.layoutPages === "One page") return whole;
  if (options.layoutPages === "Automatic" && whole.capacity.legibilityWarning === null) return whole;

  const pages = batchPagesOf(model, nonGrid, pageNames.length);
  const strips = stripsFor(options, model.rows);
  const room = roomFor(strips);
  return {
    capacity: nonGridCapacity(
      model,
      pages.map((page) => page.window),
      room.widthMm,
      room.heightMm,
      "On these pages",
    ),
    strips,
    pages,
  };
}

export interface LayoutCapacity {
  /** Printed millimetres per millimetre of real build plane. */
  scale: number;
  cellWidthMm: number;
  cellHeightMm: number;
  numberFontMm: number;
  colsPerPage: number;
  rowsPerPage: number;
  /** How small a cell may get before its number stops being readable. */
  minCellWidthMm: number;
  /** Set when the chosen settings put the numbers below that floor. */
  legibilityWarning: string | null;
}

export interface LayoutPage {
  pageRow: number;
  pageCol: number;
  /** Plan indices, `start` inclusive and `end` exclusive. */
  rowStart: number;
  rowEnd: number;
  colStart: number;
  colEnd: number;
  /**
   * For a page of one batch (a circle field's quarter), which batch: only its
   * dominoes are drawn. Undefined on every other page.
   */
  batch?: number;
  label: string;
  /** The model-space window this page shows, in millimetres before scaling. */
  originXMm: number;
  originYMm: number;
  windowWidthMm: number;
  windowHeightMm: number;
}

export interface PaginatedLayout {
  model: PlanModel;
  options: LayoutPlanOptions;
  geometry: PageGeometry;
  capacity: LayoutCapacity;
  tracks: Tracks;
  /** The room kept on every grid page for its row and column numbers. */
  strips: AxisStrips;
  pages: LayoutPage[];
}

/**
 * Works out the cell size and how many rows and columns fit on a page, without
 * yet deciding where the page boundaries land. Split out from `paginateLayout`
 * because the options dialog shows these figures live as the user types, and has
 * no use for the page list.
 */
export function resolveCapacity(
  model: PlanModel,
  options: LayoutPlanOptions,
): LayoutCapacity {
  const geometry = pageGeometry(options.paper, options.orientation);
  const tracks = measureTracks(model);

  // An element that isn't a grid (a circle field) can't be cut into pages by
  // ranges of rows and columns: it goes on one page whole, or on a page per
  // batch.
  if (model.nonGrid) return resolveNonGridLayout(model, options).capacity;

  // The bleed comes off both axes: the edge rules are drawn outside the grid, so
  // the grid itself has that much less room than the printable area. So do the
  // strips for the row and column numbers.
  const strips = stripsFor(options, model.rows);
  const gridWidthMm = geometry.printableWidthMm - 2 * EDGE_BLEED_MM - strips.leftRightMm;
  const gridHeightMm =
    geometry.printableHeightMm - HEADER_HEIGHT_MM - 2 * EDGE_BLEED_MM - strips.topBottomMm;

  const { digits, minCellWidthMm } = numberSizing(model);

  const colPageBreaks = columnBreaks(model, options);
  const rowPageBreaks = rowBreaks(model, options);
  const { colAdvanceMm, colOverhangMm, rowAdvanceMm, rowOverhangMm, dominoWidthMm, dominoHeightMm } =
    tracks;

  // Guard against a degenerate element with no measurable footprint.
  if (colAdvanceMm <= 0 || rowAdvanceMm <= 0 || dominoWidthMm <= 0 || dominoHeightMm <= 0) {
    return {
      scale: 1,
      cellWidthMm: 0,
      cellHeightMm: 0,
      numberFontMm: MIN_NUMBER_FONT_MM,
      colsPerPage: model.cols,
      rowsPerPage: model.rows,
      minCellWidthMm,
      legibilityWarning: null,
    };
  }

  // The smallest cell whose number still reads. Everything starts from here,
  // because it is the size that fits the most on a page. The number must fit
  // the domino's width, and its height too where that is the shorter side (a
  // heck wall's dominoes, lying on their sides).
  const minScale = Math.max(
    minCellWidthMm / dominoWidthMm,
    MIN_NUMBER_FONT_MM / (NUMBER_HEIGHT_SHARE * dominoHeightMm),
  );

  // How large a cell may be before MAX_CELL_SIZE_MM stops it.
  const maxScale = MAX_CELL_SIZE_MM / Math.min(dominoWidthMm, dominoHeightMm);

  /**
   * How many columns and rows fit at a given scale.
   *
   * `FIT_EPS` is not a fudge factor, and dropping it costs a whole page. The
   * growth step below picks a scale at which exactly `neededCols` fill the
   * width — but dividing the width back by that cell size lands on
   * 59.999999999999996 rather than 60, which floors to 59, loses a whole
   * division, and pushes a two-page layout onto three. The slack is far smaller
   * than any real difference in fit and far larger than the rounding error.
   * fieldElement's `GEOMETRY_EPS` exists for the same reason in `fitCount`.
   *
   * n columns span n × advance + overhang (see Tracks.colAdvanceMm), so the
   * overhang comes off the page before the advances are counted. A field has
   * none, which leaves this the plain width over cell width it always was.
   */
  const fitsAt = (scale: number) => ({
    cols: Math.max(
      1,
      Math.floor((gridWidthMm / scale - colOverhangMm) / colAdvanceMm + FIT_EPS),
    ),
    rows: Math.max(
      1,
      Math.floor((gridHeightMm / scale - rowOverhangMm) / rowAdvanceMm + FIT_EPS),
    ),
  });

  /** The largest scale at which a page still holds `cols` by `rows`. */
  const scaleHolding = (cols: number, rows: number) =>
    Math.min(
      gridWidthMm / (cols * colAdvanceMm + colOverhangMm),
      gridHeightMm / (rows * rowAdvanceMm + rowOverhangMm),
    );

  let scale: number;
  let colsPerPage: number;
  let rowsPerPage: number;
  let legibilityWarning: string | null = null;

  if (options.pagination === "Paginate Manually") {
    colsPerPage = Math.max(1, Math.floor(options.colsPerPage));
    rowsPerPage = Math.max(1, Math.floor(options.rowsPerPage));
    scale = Math.min(scaleHolding(colsPerPage, rowsPerPage), maxScale);
  } else {
    // "Paginate Automatically" and "Fit to Pages" are the same calculation. The
    // only thing that differs is where the two page counts come from: Automatic
    // works out both, and Fit to Pages uses the ones the user typed and works
    // out the rest — which is exactly what a blank box means there.
    //
    // The worked-out answer for an axis is the fewest pages it needs at the
    // smallest cell whose number still reads, which is the fewest pages
    // possible.
    const atMin = fitsAt(minScale);
    const fewestPagesWide = pageCountAt(atMin.cols, model.cols, colPageBreaks);
    const fewestPagesLong = pageCountAt(atMin.rows, model.rows, rowPageBreaks);

    // Only "Fit to Pages" reads these, so Automatic asks for nothing and takes
    // both worked-out counts.
    const fitToPages = options.pagination === "Fit to Pages";
    const requestedWide =
      fitToPages && options.pagesWide !== null
        ? Math.max(1, Math.floor(options.pagesWide))
        : null;
    const requestedLong =
      fitToPages && options.pagesLong !== null
        ? Math.max(1, Math.floor(options.pagesLong))
        : null;

    // The fewest dominoes a page may hold and still land on that page count,
    // rounded **up** to a whole division — rounding down would need one more
    // page than was asked for.
    const neededCols = perPageUp(requestedWide ?? fewestPagesWide, model.cols, colPageBreaks);
    const neededRows = perPageUp(requestedLong ?? fewestPagesLong, model.rows, rowPageBreaks);

    scale = Math.min(scaleHolding(neededCols, neededRows), maxScale);

    // A page count the user typed wins outright, and the warning below says so
    // when it will print too small to read. With nothing typed there is nobody
    // to overrule, so the cell never drops below the legibility floor.
    if (requestedWide === null && requestedLong === null) {
      scale = Math.max(minScale, scale);
    }

    // Then **fill each page as far as it will go** at that size, rather than
    // spreading the element evenly over the pages. Only one axis can bind the
    // cell size, so the other is usually left with room to spare — and an even
    // spread wastes it: 86 dominoes over two pages came out 43/43 with space for
    // 64 on each, where filling gives 60/26 and puts the whole of the first page
    // to use. The leftovers land on the last page, which is what a builder
    // working left to right expects.
    //
    // This cannot overrun a requested count: the scale above already guarantees
    // at least `neededCols` fit, and `neededCols` is a whole number of
    // divisions, so flooring what fits can only land on or above it.
    //
    // Growing the cell at all is the other half of the Automatic rule, and
    // leaving it out is what once left the grid ending short of the right
    // margin: the scale stayed at the legibility floor however much room was
    // going spare. Growing without settling the page count first would be the
    // opposite mistake, silently turning a one-sheet layout into two.
    const room = fitsAt(scale);
    colsPerPage = perPageDown(room.cols, model.cols, colPageBreaks);
    rowsPerPage = perPageDown(room.rows, model.rows, rowPageBreaks);
  }

  // The size each domino prints at, which is what its number has to fit in.
  const cellWidthMm = dominoWidthMm * scale;
  const cellHeightMm = dominoHeightMm * scale;
  const numberFontMm = numberFontFor(cellWidthMm, cellHeightMm, digits);

  // Too small to read, whether the domino's width or its height is what limits
  // the number. (On a field it is always the width, so this is the same test as
  // the cell being narrower than minCellWidthMm.)
  if (numberFontMm < MIN_NUMBER_FONT_MM - 1e-6) {
    const legibleCols = fitsAt(minScale).cols;
    legibilityWarning =
      `At ${colsPerPage} dominoes across, each prints ${cellWidthMm.toFixed(1)} × ` +
      `${cellHeightMm.toFixed(1)}mm and its number will be too small to read. About ` +
      `${legibleCols} across is the most this page size can show legibly.`;
  }

  return {
    scale,
    cellWidthMm,
    cellHeightMm,
    numberFontMm,
    colsPerPage,
    rowsPerPage,
    minCellWidthMm,
    legibilityWarning,
  };
}

export function paginateLayout(
  model: PlanModel,
  options: LayoutPlanOptions,
): PaginatedLayout {
  const geometry = pageGeometry(options.paper, options.orientation);
  const tracks = measureTracks(model);

  // An element that isn't a grid is one page showing all of it, or a page per
  // batch, each named by its type.
  if (model.nonGrid) {
    const nonGridLayout = resolveNonGridLayout(model, options);
    const pageNames = model.nonGrid.batchPages?.names ?? [];
    const pages = nonGridLayout.pages.map(
      (page, pageIndex): LayoutPage => {
        const rows = `${model.rowNamePlural} ${page.rowStart + 1}-${page.rowEnd}`;
        return {
          pageRow: 0,
          pageCol: pageIndex,
          rowStart: page.rowStart,
          rowEnd: page.rowEnd,
          colStart: 0,
          colEnd: model.cols,
          batch: page.batch,
          label: page.batch === undefined ? rows : `${pageNames[page.batch]} — ${rows}`,
          originXMm: page.window.originXMm,
          originYMm: page.window.originYMm,
          windowWidthMm: page.window.widthMm,
          windowHeightMm: page.window.heightMm,
        };
      },
    );
    return {
      model,
      options,
      geometry,
      capacity: nonGridLayout.capacity,
      tracks,
      strips: nonGridLayout.strips,
      pages,
    };
  }

  const capacity = resolveCapacity(model, options);
  const strips = stripsFor(options, model.rows);

  const colRuns = pageCuts(model.cols, capacity.colsPerPage, columnBreaks(model, options));
  const rowRuns = pageCuts(model.rows, capacity.rowsPerPage, rowBreaks(model, options));

  // Every page: each run of rows (from row 1, which is at the bottom of the
  // drawing when the rows count up), crossed with each run of columns.
  const pages: LayoutPage[] = [];
  rowRuns.forEach(([rowStart, rowEnd], pageRow) => {
    colRuns.forEach(([colStart, colEnd], pageCol) => {
      // The window takes in the whole of its first and last tracks. Measured
      // from both ends because rows that count up run up the page, so the
      // first row is then the lowest rather than the highest.
      const originXMm = Math.min(tracks.colStartMm[colStart], tracks.colStartMm[colEnd - 1]);
      const farXMm = Math.max(tracks.colEndMm[colStart], tracks.colEndMm[colEnd - 1]);
      const originYMm = Math.min(tracks.rowStartMm[rowStart], tracks.rowStartMm[rowEnd - 1]);
      const farYMm = Math.max(tracks.rowEndMm[rowStart], tracks.rowEndMm[rowEnd - 1]);
      pages.push({
        pageRow,
        pageCol,
        rowStart,
        rowEnd,
        colStart,
        colEnd,
        // Both counted from 1, matching what is printed inside the legend and
        // what a builder reads off the grid.
        label:
          `Page ${pageRow + 1}:${pageCol + 1} — ` +
          `Rows ${rowStart + 1}-${rowEnd}, Columns ${colStart + 1}-${colEnd}`,
        originXMm,
        originYMm,
        windowWidthMm: farXMm - originXMm,
        windowHeightMm: farYMm - originYMm,
      });
    });
  });

  return { model, options, geometry, capacity, tracks, strips, pages };
}