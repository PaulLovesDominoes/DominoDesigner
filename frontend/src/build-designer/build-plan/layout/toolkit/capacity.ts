import type { PlanDomino, PlanModel } from "../../model";
import { perPageDown, perPageUp, pageCountAt, type PageBreaks } from "./pageBreaks";
import { MAX_CELL_SIZE_MM, MIN_NUMBER_FONT_MM, NUMBER_HEIGHT_SHARE, numberFontFor, numberSizing } from "./printSizes";
import type { Tracks } from "./tracks";

/**
 * How big each domino prints, and how much goes on a page: worked out from the
 * smallest cell whose number still reads (printSizes.ts says why).
 *
 * Two ways in. `resolveGridCapacity` is for an element printed as rows and
 * columns cut into pages; `fitWindowsCapacity` is for one whose pages each
 * show a given part of it, scaled to fit.
 */

/**
 * How many dominoes go on a page.
 *
 * The ids are the labels the user sees, the same convention PAGE_BREAK_RULES and
 * PaperSizeId follow, so `SelectField` takes them with nothing mapping back.
 */
export const PAGINATION_MODES = [
  "Paginate Automatically",
  "Fit to Pages",
  "Paginate Manually",
] as const;
export type PaginationMode = (typeof PAGINATION_MODES)[number];

/** The settings resolveGridCapacity reads, which any layout's settings may include. */
export interface PagingSettings {
  /**
   * Automatic by default: it works the capacity out from the smallest cell whose
   * number still reads, which is the answer the user would otherwise have to
   * find by printing. The other two modes each read one pair of fields below and
   * ignore the other, so only the pair in use is shown.
   */
  pagination: PaginationMode;
  /** Read only under "Paginate Manually". */
  rowsPerPage: number;
  colsPerPage: number;
  /**
   * Read only under "Fit to Pages", and each may be left blank — null meaning
   * "work this axis out for me", which is the same answer Automatic would give
   * for it. Both blank therefore behaves exactly like "Paginate Automatically",
   * which is where they start.
   */
  pagesWide: number | null;
  pagesLong: number | null;
}

export const DEFAULT_PAGING_SETTINGS: PagingSettings = {
  pagination: "Paginate Automatically",
  rowsPerPage: 10,
  colsPerPage: 40,
  pagesWide: null,
  pagesLong: null,
};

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

/** Slack for the "how many fit" divisions — see `fitsAt` for why it is needed. */
const FIT_EPS = 1e-6;

/**
 * Works out the cell size and how many rows and columns fit on a page, without
 * yet deciding where the page boundaries land. `room` is what the drawing has
 * on the page (printSizes.ts's `drawingRoom`); the breaks say where pages may
 * end along each axis.
 */
export function resolveGridCapacity(
  model: PlanModel,
  tracks: Tracks,
  room: { widthMm: number; heightMm: number },
  paging: PagingSettings,
  colPageBreaks: PageBreaks,
  rowPageBreaks: PageBreaks,
): LayoutCapacity {
  const gridWidthMm = room.widthMm;
  const gridHeightMm = room.heightMm;

  const { digits, minCellWidthMm } = numberSizing(model);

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

  if (paging.pagination === "Paginate Manually") {
    colsPerPage = Math.max(1, Math.floor(paging.colsPerPage));
    rowsPerPage = Math.max(1, Math.floor(paging.rowsPerPage));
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
    const fitToPages = paging.pagination === "Fit to Pages";
    const requestedWide =
      fitToPages && paging.pagesWide !== null ? Math.max(1, Math.floor(paging.pagesWide)) : null;
    const requestedLong =
      fitToPages && paging.pagesLong !== null ? Math.max(1, Math.floor(paging.pagesLong)) : null;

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
    const fitting = fitsAt(scale);
    colsPerPage = perPageDown(fitting.cols, model.cols, colPageBreaks);
    rowsPerPage = perPageDown(fitting.rows, model.rows, rowPageBreaks);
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

/** A rectangle of the drawing, in plan millimetres before scaling. */
export interface PlanWindow {
  originXMm: number;
  originYMm: number;
  widthMm: number;
  heightMm: number;
}

/**
 * The rectangle round a domino as it is drawn, turned about where it stands.
 * Turning an offset (a, b) to face (dx, dy) gives (a·dx − b·dy, a·dy + b·dx).
 */
export function drawnDominoWindow(domino: PlanDomino): PlanWindow {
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

/**
 * The capacity of a layout whose pages each show one of `windows`: scaled down
 * until the largest fits the room a drawing has, and never up past
 * MAX_CELL_SIZE_MM. One scale for every page, so pages laid side by side tile.
 *
 * There are no tracks to measure a cell from, so the cell is one domino's own
 * room, which must be the same for every domino of the element. The user's
 * page settings can't make it any bigger, so the warning suggests a bigger
 * sheet instead; `onWhat` begins it ("On one page").
 */
export function fitWindowsCapacity(
  model: PlanModel,
  windows: readonly PlanWindow[],
  room: { widthMm: number; heightMm: number },
  onWhat: string,
): LayoutCapacity {
  const { digits, minCellWidthMm } = numberSizing(model);
  const dominoWidthMm = model.dominoes[0]?.w ?? 0;
  const dominoHeightMm = model.dominoes[0]?.h ?? 0;
  // The largest scale at which every window fits the page both ways.
  let fitScale = Infinity;
  for (const window of windows) {
    if (window.widthMm > 0) fitScale = Math.min(fitScale, room.widthMm / window.widthMm);
    if (window.heightMm > 0) fitScale = Math.min(fitScale, room.heightMm / window.heightMm);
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
