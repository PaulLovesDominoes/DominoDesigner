import { inchesAndFraction } from "../../../utils/units";
import { escapeHtml, legendHtml, mm, pageHeaderHtml, planDocument } from "../html";
import type { PlanDomino, PlanNonGrid } from "../model";
import {
  numberingSteps,
  placeAxisLabels,
  type AxisPlace,
  type PlacedAxisLabel,
} from "./axisLabels";
import type { LayoutPlanOptions } from "./object-model";
import {
  AXIS_NUMBER_FONT_MM,
  AXIS_STRIP_PADDING_MM,
  axisNumberLengthMm,
  dominoBatch,
  EDGE_BLEED_MM,
  type AxisStrips,
  type LayoutPage,
  type PaginatedLayout,
} from "./paginate";

/**
 * Turning a paginated layout into a printable document.
 *
 * Each page is drawn as one inline SVG in millimetres. SVG rather than a grid of
 * HTML boxes for three reasons, and the third is the one that matters longest:
 *
 *   - One exact coordinate system. Every domino, rule and number is placed in
 *     printed millimetres, so what the pagination worked out is what appears.
 *   - The thick division rules are just lines. Drawn as borders on the cells
 *     they would shrink the cells they landed on, making the grid uneven; drawn
 *     as lines they sit over the top and change nothing.
 *   - It prints as vectors at the printer's own resolution, and an element type
 *     that lays its dominoes out in rings or a spiral would need rotated and
 *     curved marks, which SVG already draws. Nothing about that would need a
 *     different document format.
 */

/** Hairline round each domino, so the grid reads as cells even in one colour. */
const CELL_STROKE_MM = 0.08;
const MAJOR_RULE_MM = 1.0;
const MINOR_RULE_MM = 0.45;
/** The grid's own outline, where no division falls on it. */
const BORDER_RULE_MM = 0.5;
/** An element's guide lines, when it isn't a grid; thinner than any division rule. */
const GUIDE_LINE_MM = 0.3;
/** The least space between two row or column numbers. */
const AXIS_LABEL_GAP_MM = 0.8;
/** The row and column numbers' color: dark, but lighter than a cell's number. */
const AXIS_LABEL_COLOR = "#444";

/**
 * Lays the dominoes out by plan row and column so each page can pick out its own
 * window without walking all of them again. A missing entry is simply a position
 * with no domino, which draws as nothing.
 */
function indexByRowCol(plan: PaginatedLayout): Array<PlanDomino | undefined> {
  const cells: Array<PlanDomino | undefined> = new Array(
    plan.model.rows * plan.model.cols,
  );
  for (const domino of plan.model.dominoes) {
    cells[domino.row * plan.model.cols + domino.col] = domino;
  }
  return cells;
}

function pageSvg(
  plan: PaginatedLayout,
  page: LayoutPage,
  cells: Array<PlanDomino | undefined>,
): string {
  const { scale, numberFontMm } = plan.capacity;
  const { colStartMm, rowStartMm, rowEndMm } = plan.tracks;
  const widthMm = page.windowWidthMm * scale;
  const heightMm = page.windowHeightMm * scale;

  const rects: string[] = [];
  const numbers: string[] = [];

  const { nonGrid } = plan.model;
  // Every domino on the page, by row and column.
  for (let row = page.rowStart; row < page.rowEnd; row++) {
    for (let col = page.colStart; col < page.colEnd; col++) {
      const domino = cells[row * plan.model.cols + col];
      if (!domino) continue;
      // A batch page (a circle field's quarter) draws only its own batch.
      if (nonGrid && page.batch !== undefined && dominoBatch(nonGrid, domino) !== page.batch) continue;

      const x = (domino.x - page.originXMm) * scale;
      const y = (domino.y - page.originYMm) * scale;
      const w = domino.w * scale;
      const h = domino.h * scale;
      const color = plan.model.colors[domino.colorIndex];

      // A turned domino is the same rectangle, turned about where the domino
      // stands. SVG's `rotate(angle cx cy)` does exactly that, so the cell needs
      // no corners worked out. A domino square to the page gets no transform,
      // keeping a field's document as it always was.
      const turned = domino.directionX !== 1 || domino.directionY !== 0;
      const pivotX = (domino.pivotX - page.originXMm) * scale;
      const pivotY = (domino.pivotY - page.originYMm) * scale;
      const turnAttribute = turned
        ? ` transform="rotate(${mm(
            (Math.atan2(domino.directionY, domino.directionX) * 180) / Math.PI,
          )} ${mm(pivotX)} ${mm(pivotY)})"`
        : "";

      // A hidden domino is a gap in the field: outlined so the hole is visible
      // in the grid, but with no fill and no number to read.
      rects.push(
        `<rect x="${mm(x)}" y="${mm(y)}" width="${mm(w)}" height="${mm(h)}" fill="${
          color ? color.hex : "none"
        }"${turnAttribute}/>`,
      );
      if (color && numberFontMm > 0) {
        // The number goes in the middle of the drawn cell but stays upright, so
        // it is not turned with the rectangle: instead the rectangle's middle is
        // carried round the pivot by hand. Turning an offset (a, b) to face
        // (dx, dy) gives (a·dx − b·dy, a·dy + b·dx).
        const offsetX = x + w / 2 - pivotX;
        const offsetY = y + h / 2 - pivotY;
        const numberX = pivotX + offsetX * domino.directionX - offsetY * domino.directionY;
        const numberY = pivotY + offsetX * domino.directionY + offsetY * domino.directionX;
        numbers.push(
          `<text x="${mm(numberX)}" y="${mm(numberY)}" fill="${color.textColor}">${
            color.number
          }</text>`,
        );
      }
    }
  }

  const labels = pageAxisLabels(plan, page);

  // An element that isn't a grid has no division rules and no edges to mark.
  // It draws its own guide lines instead (a circle field's four lines out from
  // the center, where its batches start), under the dominoes, so they show in
  // the spaces between them without crossing any number. Each is cut off at
  // the page's edge, since a batch page shows only part of the element.
  if (nonGrid) {
    const guides = nonGrid.guideLines.flatMap((line) => {
      const onPage = clipSegmentToRect(
        (line.x1 - page.originXMm) * scale,
        (line.y1 - page.originYMm) * scale,
        (line.x2 - page.originXMm) * scale,
        (line.y2 - page.originYMm) * scale,
        widthMm,
        heightMm,
      );
      if (!onPage) return [];
      const [x1, y1, x2, y2] = onPage;
      return [`<line x1="${mm(x1)}" y1="${mm(y1)}" x2="${mm(x2)}" y2="${mm(y2)}"/>`];
    });
    return svgPage(
      widthMm,
      heightMm,
      `<g stroke="#000" stroke-width="${GUIDE_LINE_MM}">${guides.join("")}</g>` +
        cellsAndNumbers(rects, numbers, numberFontMm) +
        axisLabelsSvg(plan, labels, widthMm, heightMm),
      plan.strips,
      labels.sides,
    );
  }

  // Division rules *inside* this page. Counted from the whole plan's origin, so
  // the thick rules land on the same numbers the page header prints.
  //
  // Staggered columns get none: a rule at a column's start would run through
  // the middle of a domino in every other row.
  const { staggeredColumns, rowsCountUp } = plan.model;
  const rules: string[] = [];
  for (let col = page.colStart + 1; col < page.colEnd && !staggeredColumns; col++) {
    const width = colRuleWidth(plan, col);
    if (!width) continue;
    const x = (colStartMm[col] - page.originXMm) * scale;
    rules.push(
      `<line x1="${mm(x)}" y1="0" x2="${mm(x)}" y2="${mm(heightMm)}" stroke-width="${width}"/>`,
    );
  }
  for (let row = page.rowStart + 1; row < page.rowEnd; row++) {
    const width = rowRuleWidth(plan, row);
    if (!width) continue;
    // The rule goes between this row and the one numbered before it: along this
    // row's top edge when the rows run down the page, and along its bottom
    // edge when they count up from the bottom.
    const boundaryMm = rowsCountUp ? rowEndMm[row] : rowStartMm[row];
    const y = (boundaryMm - page.originYMm) * scale;
    rules.push(
      `<line x1="0" y1="${mm(y)}" x2="${mm(widthMm)}" y2="${mm(y)}" stroke-width="${width}"/>`,
    );
  }

  // The four edges. Each carries its own division's weight where one lands on
  // it, so a template ending exactly at the edge of a sheet says so — the whole
  // point being to show a builder that it does not continue overleaf. Where no
  // division falls there it is just the grid's outline.
  //
  // All four rather than only the trailing pair: the right edge of one sheet and
  // the left edge of the next are the *same* boundary, and they have to match
  // when the sheets are laid side by side.
  const colEdge = (col: number) => Math.max(BORDER_RULE_MM, colRuleWidth(plan, col));
  const rowEdge = (row: number) => Math.max(BORDER_RULE_MM, rowRuleWidth(plan, row));

  // Staggered columns have no divisions, so their side edges are only the
  // grid's outline. Rows that count up have their first row at the bottom of
  // the page, so the bottom edge is the one before it.
  const left = staggeredColumns ? BORDER_RULE_MM : colEdge(page.colStart);
  const right = staggeredColumns ? BORDER_RULE_MM : colEdge(page.colEnd);
  const top = rowEdge(rowsCountUp ? page.rowEnd : page.rowStart);
  const bottom = rowEdge(rowsCountUp ? page.rowStart : page.rowEnd);

  rules.push(
    `<line x1="0" y1="0" x2="0" y2="${mm(heightMm)}" stroke-width="${left}"/>`,
    `<line x1="${mm(widthMm)}" y1="0" x2="${mm(widthMm)}" y2="${mm(
      heightMm,
    )}" stroke-width="${right}"/>`,
    `<line x1="0" y1="0" x2="${mm(widthMm)}" y2="0" stroke-width="${top}"/>`,
    `<line x1="0" y1="${mm(heightMm)}" x2="${mm(widthMm)}" y2="${mm(
      heightMm,
    )}" stroke-width="${bottom}"/>`,
  );

  return svgPage(
    widthMm,
    heightMm,
    cellsAndNumbers(rects, numbers, numberFontMm) +
      `<g stroke="#000">${rules.join("")}</g>` +
      axisLabelsSvg(plan, labels, widthMm, heightMm),
    plan.strips,
    labels.sides,
  );
}

/**
 * The part of a line from (x1, y1) to (x2, y2) inside the rectangle from (0, 0)
 * to (width, height), or null if none of it is.
 *
 * The line's points are (x1, y1) + t · (dx, dy) for t from 0 to 1. Each of the
 * rectangle's four edges keeps a range of t, and what is left after all four is
 * the part inside.
 */
function clipSegmentToRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  height: number,
): [number, number, number, number] | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let tStart = 0;
  let tEnd = 1;
  // Each edge as "step · t ≤ room": left, right, top, bottom.
  const edges: Array<[number, number]> = [
    [-dx, x1],
    [dx, width - x1],
    [-dy, y1],
    [dy, height - y1],
  ];
  for (const [step, room] of edges) {
    if (step === 0) {
      // Running along this edge: wholly outside it, or no limit at all.
      if (room < 0) return null;
      continue;
    }
    const t = room / step;
    if (step < 0) tStart = Math.max(tStart, t);
    else tEnd = Math.min(tEnd, t);
  }
  if (tStart > tEnd) return null;
  return [x1 + tStart * dx, y1 + tStart * dy, x1 + tEnd * dx, y1 + tEnd * dy];
}

/**
 * How far apart the numbers are counted where there are no regular divisions
 * (an element built in sections, or staggered columns): as if divided this
 * often, so the 10s, then the 5s, then every one.
 */
const IRREGULAR_NUMBERING_SPACING = 20;

/**
 * The finer steps the numbers go in along an axis: halvings of the closest
 * divisions, or as if divided every IRREGULAR_NUMBERING_SPACING when they
 * aren't regular.
 */
function axisNumberingSteps(regular: boolean, major: number, minor: number): number[] {
  if (!regular) return numberingSteps(IRREGULAR_NUMBERING_SPACING);
  const spacings = [major, minor].filter((spacing) => spacing >= 1);
  return numberingSteps(spacings.length > 0 ? Math.min(...spacings) : IRREGULAR_NUMBERING_SPACING);
}

/** Which side of the drawing each strip of numbers is on. */
export interface StripSides {
  leftRight: "left" | "right";
  topBottom: "top" | "bottom";
}

/** A grid page's numbers: its rows down the left, its columns across the top. */
const GRID_STRIP_SIDES: StripSides = { leftRight: "left", topBottom: "top" };

/**
 * The numbers one page prints beside its drawing, each placed in printed mm
 * from the drawing's top-left corner, and which sides they go on. On a grid
 * page the numbers along the top are its columns and those down the side its
 * rows; on a batch page (a circle field's quarter) both are row numbers. Both
 * lists are empty when there are none to print.
 */
export interface PageAxisLabels {
  alongTopBottom: PlacedAxisLabel[];
  alongLeftRight: PlacedAxisLabel[];
  sides: StripSides;
}

export function pageAxisLabels(plan: PaginatedLayout, page: LayoutPage): PageAxisLabels {
  const { strips } = plan;
  if (strips.topBottomMm === 0 && strips.leftRightMm === 0) {
    return { alongTopBottom: [], alongLeftRight: [], sides: GRID_STRIP_SIDES };
  }
  if (plan.model.nonGrid) return batchPageLabels(plan, page, plan.model.nonGrid);
  const { scale } = plan.capacity;
  const { rowStartMm, rowEndMm } = plan.tracks;
  const widthMm = page.windowWidthMm * scale;
  const heightMm = page.windowHeightMm * scale;

  // Columns: one place for every domino on the page, so a column standing in
  // two places across it (a heck wall's) can be numbered over each.
  const columnPlaces: AxisPlace[] = [];
  for (const domino of plan.model.dominoes) {
    if (domino.row < page.rowStart || domino.row >= page.rowEnd) continue;
    if (domino.col < page.colStart || domino.col >= page.colEnd) continue;
    const startMm = (domino.x - page.originXMm) * scale;
    columnPlaces.push({
      index: domino.col,
      startMm,
      endMm: startMm + domino.w * scale,
      order: domino.row,
    });
  }
  // Staggered columns have no divisions to number.
  const { options } = plan;
  const { staggeredColumns, sections } = plan.model;
  const columns = placeAxisLabels(columnPlaces, {
    pageStart: page.colStart,
    isDivision: (col) => !staggeredColumns && colRuleWidth(plan, col) > 0,
    steps: axisNumberingSteps(
      !staggeredColumns && !sections,
      options.majorCols,
      options.minorCols,
    ),
    labelLengthMm: (col) => axisNumberLengthMm(col + 1),
    gapMm: AXIS_LABEL_GAP_MM,
    // The first number may reach into the empty corner above the row numbers.
    minMm: -strips.leftRightMm,
    maxMm: widthMm + EDGE_BLEED_MM,
  });

  // Rows: one place each, skipping any with no dominoes.
  const rowPlaces: AxisPlace[] = [];
  for (let row = page.rowStart; row < page.rowEnd; row++) {
    if (rowEndMm[row] <= rowStartMm[row]) continue;
    rowPlaces.push({
      index: row,
      startMm: (rowStartMm[row] - page.originYMm) * scale,
      endMm: (rowEndMm[row] - page.originYMm) * scale,
      order: row,
    });
  }
  const rows = placeAxisLabels(rowPlaces, {
    pageStart: page.rowStart,
    isDivision: (row) => rowRuleWidth(plan, row) > 0,
    steps: axisNumberingSteps(!sections, options.majorRows, options.minorRows),
    // A row number is stacked down the edge, so what it takes up is its height.
    labelLengthMm: () => AXIS_NUMBER_FONT_MM,
    gapMm: AXIS_LABEL_GAP_MM,
    minMm: -EDGE_BLEED_MM,
    maxMm: heightMm + EDGE_BLEED_MM,
  });

  return { alongTopBottom: columns, alongLeftRight: rows, sides: GRID_STRIP_SIDES };
}

/**
 * A batch page's numbers (a circle field's quarter): each row's number along
 * the page's two straight sides, level with where the row crosses them.
 *
 * Where a row crosses a side is where its batch begins or ends: this batch's
 * first domino, and the next batch's (on the next page), which for a circle
 * field both stand on an axis. Each set goes on the page edge it lies nearest,
 * one on a side and one on the top or bottom. A row of a single batch (the
 * domino trigger's seven) crosses no side and gets no number.
 */
function batchPageLabels(plan: PaginatedLayout, page: LayoutPage, nonGrid: PlanNonGrid): PageAxisLabels {
  const none: PageAxisLabels = { alongTopBottom: [], alongLeftRight: [], sides: GRID_STRIP_SIDES };
  if (page.batch === undefined) return none;
  const batch = page.batch;
  const { scale } = plan.capacity;
  const widthMm = page.windowWidthMm * scale;
  const heightMm = page.windowHeightMm * scale;
  const { cols } = plan.model;

  // Every domino by row and column, to find the batch starts.
  const dominoAt = new Map<number, PlanDomino>();
  for (const domino of plan.model.dominoes) dominoAt.set(domino.row * cols + domino.col, domino);

  /** A row's domino where a batch starts, as a printed point on this page. */
  interface Crossing {
    row: number;
    x: number;
    y: number;
    domino: PlanDomino;
  }
  const firstOfBatch: Crossing[] = [];
  const firstOfNext: Crossing[] = [];
  // Each row on the page that has more than one batch.
  for (let row = page.rowStart; row < page.rowEnd; row++) {
    const starts = nonGrid.batchStartsByRow[row] ?? [];
    if (starts.length < 2 || batch >= starts.length) continue;
    const crossingAt = (col: number): Crossing | undefined => {
      const domino = dominoAt.get(row * cols + col);
      if (!domino) return undefined;
      return {
        row,
        x: (domino.pivotX - page.originXMm) * scale,
        y: (domino.pivotY - page.originYMm) * scale,
        domino,
      };
    };
    const first = crossingAt(starts[batch]);
    const next = crossingAt(starts[(batch + 1) % starts.length]);
    if (first) firstOfBatch.push(first);
    if (next) firstOfNext.push(next);
  }
  if (firstOfBatch.length === 0 || firstOfNext.length === 0) return none;

  type Side = "left" | "right" | "top" | "bottom";
  /** How far a point is from one of the page's edges. */
  const distanceTo = (side: Side, crossing: Crossing) =>
    side === "left"
      ? crossing.x
      : side === "right"
        ? widthMm - crossing.x
        : side === "top"
          ? crossing.y
          : heightMm - crossing.y;
  /** The edge, of those allowed, the crossings lie nearest on the whole. */
  const nearestSide = (crossings: Crossing[], allowed: Side[]): Side => {
    let best = allowed[0];
    let bestTotal = Infinity;
    // Each allowed edge, keeping the nearest.
    for (const side of allowed) {
      const total = crossings.reduce((sum, crossing) => sum + Math.abs(distanceTo(side, crossing)), 0);
      if (total < bestTotal) {
        best = side;
        bestTotal = total;
      }
    }
    return best;
  };
  const firstSide = nearestSide(firstOfBatch, ["left", "right", "top", "bottom"]);
  const firstIsLeftRight = firstSide === "left" || firstSide === "right";
  const nextSide = nearestSide(firstOfNext, firstIsLeftRight ? ["top", "bottom"] : ["left", "right"]);
  const [leftRightCrossings, topBottomCrossings] = firstIsLeftRight
    ? [firstOfBatch, firstOfNext]
    : [firstOfNext, firstOfBatch];
  const sides: StripSides = {
    leftRight: (firstIsLeftRight ? firstSide : nextSide) as StripSides["leftRight"],
    topBottom: (firstIsLeftRight ? nextSide : firstSide) as StripSides["topBottom"],
  };

  const settings = {
    pageStart: page.rowStart,
    isDivision: () => false,
    steps: numberingSteps(IRREGULAR_NUMBERING_SPACING),
    gapMm: AXIS_LABEL_GAP_MM,
  };
  // Down the side: placed by height, each number as tall as the font.
  const alongLeftRight = placeAxisLabels(
    leftRightCrossings.map((crossing) => ({
      index: crossing.row,
      startMm: crossing.y - (crossing.domino.h * scale) / 2,
      endMm: crossing.y + (crossing.domino.h * scale) / 2,
      order: crossing.row,
    })),
    {
      ...settings,
      labelLengthMm: () => AXIS_NUMBER_FONT_MM,
      minMm: -EDGE_BLEED_MM,
      maxMm: heightMm + EDGE_BLEED_MM,
    },
  );
  // Along the top or bottom: placed across, each number as wide as its digits.
  const alongTopBottom = placeAxisLabels(
    topBottomCrossings.map((crossing) => ({
      index: crossing.row,
      startMm: crossing.x - (crossing.domino.w * scale) / 2,
      endMm: crossing.x + (crossing.domino.w * scale) / 2,
      order: crossing.row,
    })),
    {
      ...settings,
      labelLengthMm: (row) => axisNumberLengthMm(row + 1),
      minMm: -EDGE_BLEED_MM,
      maxMm: widthMm + EDGE_BLEED_MM,
    },
  );
  return { alongTopBottom, alongLeftRight, sides };
}

/**
 * The page's numbers as SVG text, in the drawing's own coordinates: in the
 * strips beside it, so at negative positions or past its far edges.
 */
function axisLabelsSvg(
  plan: PaginatedLayout,
  labels: PageAxisLabels,
  widthMm: number,
  heightMm: number,
): string {
  const { alongTopBottom, alongLeftRight, sides } = labels;
  if (alongTopBottom.length === 0 && alongLeftRight.length === 0) return "";
  const stripY = sides.topBottom === "top" ? -plan.strips.topBottomMm / 2 : heightMm + plan.strips.topBottomMm / 2;
  const stripX = sides.leftRight === "left" ? -AXIS_STRIP_PADDING_MM : widthMm + AXIS_STRIP_PADDING_MM;
  const topBottomTexts = alongTopBottom.map(
    (label) => `<text x="${mm(label.centerMm)}" y="${mm(stripY)}">${label.index + 1}</text>`,
  );
  const leftRightTexts = alongLeftRight.map(
    (label) => `<text x="${mm(stripX)}" y="${mm(label.centerMm)}">${label.index + 1}</text>`,
  );
  // Numbers on the left end at the strip's inner edge; on the right they start there.
  const leftRightAnchor = sides.leftRight === "left" ? "end" : "start";
  return (
    `<g font-size="${mm(AXIS_NUMBER_FONT_MM)}" font-family="Arial, sans-serif" ` +
    `fill="${AXIS_LABEL_COLOR}" dominant-baseline="central">` +
    `<g text-anchor="middle">${topBottomTexts.join("")}</g>` +
    `<g text-anchor="${leftRightAnchor}">${leftRightTexts.join("")}</g></g>`
  );
}

/** The dominoes' cells, then their numbers on top, as SVG groups. */
function cellsAndNumbers(rects: string[], numbers: string[], numberFontMm: number): string {
  return (
    `<g stroke="#888" stroke-width="${CELL_STROKE_MM}">${rects.join("")}</g>` +
    `<g font-size="${mm(numberFontMm)}" text-anchor="middle" dominant-baseline="central"
         font-family="Arial, sans-serif">${numbers.join("")}</g>`
  );
}

/**
 * One page's drawing, `widthMm` by `heightMm` of content, as an SVG.
 *
 * An SVG stroke straddles the line it sits on, so an edge rule would lose its
 * outer half off the side of the drawing. The bleed is room for that half; the
 * content is shifted in by the same amount so the grid still starts where the
 * pagination put it. resolveCapacity takes the same allowance off the page, so
 * this cannot push the grid past the margin.
 *
 * The strips for the numbers go on the given sides of the content, which is
 * shifted over by any on its left or top; resolveCapacity takes them off too.
 */
function svgPage(
  widthMm: number,
  heightMm: number,
  content: string,
  strips: AxisStrips,
  sides: StripSides,
): string {
  const b = EDGE_BLEED_MM;
  const outerW = strips.leftRightMm + widthMm + 2 * b;
  const outerH = strips.topBottomMm + heightMm + 2 * b;
  const shiftX = b + (sides.leftRight === "left" ? strips.leftRightMm : 0);
  const shiftY = b + (sides.topBottom === "top" ? strips.topBottomMm : 0);

  return `<svg width="${mm(outerW)}mm" height="${mm(outerH)}mm" viewBox="0 0 ${mm(
    outerW,
  )} ${mm(outerH)}" xmlns="http://www.w3.org/2000/svg">
    <g transform="translate(${mm(shiftX)} ${mm(shiftY)})">${content}</g>
  </svg>`;
}

/**
 * How thick the rule before this row or column is, or 0 for an ordinary cell
 * edge. Major wins where a boundary is both, which is why it is tested first.
 */
function ruleWidth(index: number, major: number, minor: number): number {
  if (major >= 1 && index % Math.floor(major) === 0) return MAJOR_RULE_MM;
  if (minor >= 1 && index % Math.floor(minor) === 0) return MINOR_RULE_MM;
  return 0;
}

/**
 * How thick the rule before this plan row is. An element built in sections
 * (a fall wall) has a thick rule at each join and no others; any other has one
 * every so many rows, as the options say.
 */
function rowRuleWidth(plan: PaginatedLayout, row: number): number {
  const sections = plan.model.sections;
  if (sections) return sections.rowBoundaries.includes(row) ? MAJOR_RULE_MM : 0;
  return ruleWidth(row, plan.options.majorRows, plan.options.minorRows);
}

/** The same for the rule before this plan column. */
function colRuleWidth(plan: PaginatedLayout, col: number): number {
  const sections = plan.model.sections;
  if (sections) return sections.colBoundaries.includes(col) ? MAJOR_RULE_MM : 0;
  return ruleWidth(col, plan.options.majorCols, plan.options.minorCols);
}

/**
 * The element's distances for marking out, as a line under the legend: in the
 * chosen units, with a `||` between every group. Empty when there are none.
 */
function markingsHtml(plan: PaginatedLayout, options: LayoutPlanOptions): string {
  const markings = plan.model.markings;
  if (!markings || markings.distancesMm.length === 0) return "";

  const metric = options.markingUnits === "Metric";
  const unitName = metric ? "cm" : "inches";
  // Centimeters to one decimal, which is to the millimeter.
  const written = markings.distancesMm.map((distanceMm) =>
    metric ? (distanceMm / 10).toFixed(1) : inchesAndFraction(distanceMm),
  );

  // Whether a new group starts at this distance: where the Layout draws a rule
  // before that row, when the distances are one per printed row, or else every
  // groupSize distances.
  const { groupSize } = markings;
  const startsGroup = (index: number) =>
    groupSize === "layoutRowRules" ? rowRuleWidth(plan, index) > 0 : index % groupSize === 0;

  // The distances in groups, joined with dashes within a group and || between.
  const groups: string[][] = [];
  written.forEach((distance, index) => {
    if (index === 0 || startsGroup(index)) groups.push([]);
    groups[groups.length - 1].push(distance);
  });

  return `<div class="markings">
      <div><strong>${escapeHtml(markings.title)} (${escapeHtml(markings.order)}, in ${unitName}):</strong>
        ${groups.map((group) => group.join(" -- ")).join(" &nbsp;||&nbsp; ")}</div>
      <div class="markingsNote">${escapeHtml(markings.howMeasured)}</div>
    </div>`;
}

export function emitLayoutHtml(plan: PaginatedLayout, options: LayoutPlanOptions): string {
  const cells = indexByRowCol(plan);
  const name = plan.model.ddObjectName;

  const legendPage =
    `<section class="page">${legendHtml(plan.model)}${markingsHtml(plan, options)}</section>`;

  const gridPages = plan.pages
    .map(
      (page) =>
        `<section class="page">${pageHeaderHtml(name, page.label)}` +
        `<div class="grid">${pageSvg(plan, page, cells)}</div></section>`,
    )
    .join("");

  return planDocument({
    title: `Layout — ${name}`,
    geometry: plan.geometry,
    styles: `
      .grid { line-height: 0; }
      svg { display: block; }
      .markings { margin-top: 4mm; font-size: 10pt; line-height: 1.5; }
      .markingsNote { color: #555; }
    `,
    body: legendPage + gridPages,
  });
}