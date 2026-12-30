import type { PlanDomino, PlanModel } from "../../build-plan/model";
import { pageGeometry, type PageGeometry } from "../../build-plan/paper";
import type { CommonLayoutOptions } from "../../build-plan/layout/elementLayout";
import type { AxisStrips, LaidOutLayout, LayoutSheet, SheetCell, SheetLine, StripSides } from "../../build-plan/layout/sheet";
import { numberingSteps, placeAxisLabels } from "../../build-plan/layout/toolkit/axisLabels";
import {
  drawnDominoWindow,
  fitWindowsCapacity,
  type LayoutCapacity,
  type PlanWindow,
} from "../../build-plan/layout/toolkit/capacity";
import {
  AXIS_LABEL_GAP_MM,
  IRREGULAR_NUMBERING_SPACING,
  NO_AXIS_LABELS,
  sheetEdgeNumbers,
  type PageAxisLabels,
} from "../../build-plan/layout/toolkit/edgeNumbers";
import { dominoCell, dominoesByRowCol } from "../../build-plan/layout/toolkit/gridPages";
import {
  AXIS_NUMBER_FONT_MM,
  axisNumberLengthMm,
  drawingRoom,
  EDGE_BLEED_MM,
  NO_STRIPS,
  stripsFor,
} from "../../build-plan/layout/toolkit/printSizes";
import { clipSegmentToRect, GUIDE_LINE_MM } from "../../build-plan/layout/toolkit/rules";

/**
 * A circle field's Layout, worked out: its pages, guide lines and numbers. The
 * settings panel and the declaration are in printLayout.tsx.
 *
 * A circle field isn't rows and columns on the page (its "columns" are places
 * round each circle), so it is never cut into pages by ranges of them. It
 * prints whole on one page, scaled to fit, or as four quarter pages, page k
 * holding the k-th quarter of every circle: the order a builder sets one up
 * in, matching the Sort Plan's batches. Its four axes are drawn under the
 * dominoes as guide lines, since its batches start on them.
 */

/** How the field is printed. Automatic is one page while its numbers can be read there. */
export const CIRCLE_FIELD_LAYOUT_PAGES = ["Automatic", "One page", "Four quarter pages"] as const;
export type CircleFieldLayoutPages = (typeof CIRCLE_FIELD_LAYOUT_PAGES)[number];

export interface CircleFieldLayoutSettings {
  pages: CircleFieldLayoutPages;
}

export const DEFAULT_CIRCLE_FIELD_LAYOUT_SETTINGS: CircleFieldLayoutSettings = { pages: "Automatic" };

/**
 * The quarter pages' names, in batch order. A circle goes counterclockwise
 * from its bottom domino, so its quarters come in this order.
 */
const QUARTER_NAMES = ["Lower right quarter", "Upper right quarter", "Upper left quarter", "Lower left quarter"];

/** A line to draw under the dominoes, in plan mm (y down from the drawing's top left). */
export interface PlanGuideLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** One page: the whole field, or one quarter of every circle. */
export interface CircleFieldPage {
  /** The quarter it holds, 0 being the lower right; undefined for the whole field. */
  batch?: number;
  label: string;
  /** The plan rows it holds dominoes of, `start` inclusive and `end` exclusive. */
  rowStart: number;
  rowEnd: number;
  /** The window this page shows, in plan mm before scaling. */
  originXMm: number;
  originYMm: number;
  windowWidthMm: number;
  windowHeightMm: number;
}

export interface CircleFieldPagination {
  geometry: PageGeometry;
  capacity: LayoutCapacity;
  strips: AxisStrips;
  pages: CircleFieldPage[];
}

/** Each plan row's batch starts: the Sort Plan's quarters. */
function batchStartsByRow(model: PlanModel): number[][] {
  return model.nonGrid?.batchStartsByRow ?? [];
}

/**
 * Which quarter a domino is in: the last of its circle's batches starting at
 * or before its column. The domino trigger's seven are one batch, so they go
 * with the first.
 */
export function dominoQuarter(model: PlanModel, domino: PlanDomino): number {
  const starts = batchStartsByRow(model)[domino.row] ?? [0];
  let batch = 0;
  // Each later batch start, moving on while the domino is at or past it.
  for (let index = 1; index < starts.length; index++) {
    if (starts[index] <= domino.col) batch = index;
  }
  return batch;
}

/** The page rows text, "Circles 1-13". */
function rowsText(model: PlanModel, rowStart: number, rowEnd: number): string {
  return `${model.rowNamePlural} ${rowStart + 1}-${rowEnd}`;
}

/** The four quarter pages, each framed round its own dominoes as drawn. */
function quarterPages(model: PlanModel): CircleFieldPage[] {
  const quarters = QUARTER_NAMES.map(() => ({
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
    rowStart: Infinity,
    rowEnd: -Infinity,
  }));
  // Every domino widens its quarter's page to take it in.
  for (const domino of model.dominoes) {
    const quarter = quarters[Math.min(dominoQuarter(model, domino), QUARTER_NAMES.length - 1)];
    const drawn = drawnDominoWindow(domino);
    quarter.minX = Math.min(quarter.minX, drawn.originXMm);
    quarter.maxX = Math.max(quarter.maxX, drawn.originXMm + drawn.widthMm);
    quarter.minY = Math.min(quarter.minY, drawn.originYMm);
    quarter.maxY = Math.max(quarter.maxY, drawn.originYMm + drawn.heightMm);
    quarter.rowStart = Math.min(quarter.rowStart, domino.row);
    quarter.rowEnd = Math.max(quarter.rowEnd, domino.row + 1);
  }
  // Every quarter holding dominoes gets a page.
  return quarters.flatMap((quarter, batch): CircleFieldPage[] =>
    Number.isFinite(quarter.minX)
      ? [
          {
            batch,
            label: `${QUARTER_NAMES[batch]} — ${rowsText(model, quarter.rowStart, quarter.rowEnd)}`,
            rowStart: quarter.rowStart,
            rowEnd: quarter.rowEnd,
            originXMm: quarter.minX,
            originYMm: quarter.minY,
            windowWidthMm: quarter.maxX - quarter.minX,
            windowHeightMm: quarter.maxY - quarter.minY,
          },
        ]
      : [],
  );
}

/** A page's window as a PlanWindow, for fitting it to the paper. */
const windowOf = (page: CircleFieldPage): PlanWindow => ({
  originXMm: page.originXMm,
  originYMm: page.originYMm,
  widthMm: page.windowWidthMm,
  heightMm: page.windowHeightMm,
});

/**
 * The field on one page, or on its quarter pages. Automatic takes one page
 * while its numbers are readable there, and the quarters otherwise. Only the
 * quarters get circle numbers: a whole page has no straight edge to put them
 * along. All four quarters are printed at one scale, so they tile.
 */
export function paginateCircleField(
  model: PlanModel,
  common: CommonLayoutOptions,
  settings: CircleFieldLayoutSettings,
): CircleFieldPagination {
  const geometry = pageGeometry(common.paper, common.orientation);

  const wholePage: CircleFieldPage = {
    label: rowsText(model, 0, model.rows),
    rowStart: 0,
    rowEnd: model.rows,
    originXMm: 0,
    originYMm: 0,
    windowWidthMm: model.widthMm,
    windowHeightMm: model.heightMm,
  };
  const whole: CircleFieldPagination = {
    geometry,
    capacity: fitWindowsCapacity(model, [windowOf(wholePage)], drawingRoom(geometry, NO_STRIPS), "On one page"),
    strips: NO_STRIPS,
    pages: [wholePage],
  };
  if (settings.pages === "One page") return whole;
  if (settings.pages === "Automatic" && whole.capacity.legibilityWarning === null) return whole;

  const pages = quarterPages(model);
  const strips = stripsFor(common.numberRowsAndColumns, model.rows);
  return {
    geometry,
    capacity: fitWindowsCapacity(model, pages.map(windowOf), drawingRoom(geometry, strips), "On these pages"),
    strips,
    pages,
  };
}

/**
 * A quarter page's numbers: each circle's number along the page's two
 * straight sides, level with where the circle crosses them.
 *
 * Where a circle crosses a side is where its quarter begins or ends: this
 * quarter's first domino, and the next quarter's (on the next page), which
 * both stand on an axis. Each set goes on the page edge it lies nearest, one
 * on a side and one on the top or bottom. The domino trigger's seven are one
 * batch, cross no side and get no number.
 */
export function circlePageNumbers(
  model: PlanModel,
  pagination: CircleFieldPagination,
  page: CircleFieldPage,
): PageAxisLabels {
  const { strips } = pagination;
  if (strips.topBottomMm === 0 && strips.leftRightMm === 0) return NO_AXIS_LABELS;
  if (page.batch === undefined) return NO_AXIS_LABELS;
  const batch = page.batch;
  const { scale } = pagination.capacity;
  const widthMm = page.windowWidthMm * scale;
  const heightMm = page.windowHeightMm * scale;
  const { cols } = model;

  // Every domino by row and column, to find the batch starts.
  const dominoAt = new Map<number, PlanDomino>();
  for (const domino of model.dominoes) dominoAt.set(domino.row * cols + domino.col, domino);

  /** A circle's domino where a quarter starts, as a printed point on this page. */
  interface Crossing {
    row: number;
    x: number;
    y: number;
    domino: PlanDomino;
  }
  const firstOfBatch: Crossing[] = [];
  const firstOfNext: Crossing[] = [];
  // Each circle on the page that has more than one batch.
  for (let row = page.rowStart; row < page.rowEnd; row++) {
    const starts = batchStartsByRow(model)[row] ?? [];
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
  if (firstOfBatch.length === 0 || firstOfNext.length === 0) return NO_AXIS_LABELS;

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

  const numbering = {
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
      ...numbering,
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
      ...numbering,
      labelLengthMm: (row) => axisNumberLengthMm(row + 1),
      minMm: -EDGE_BLEED_MM,
      maxMm: widthMm + EDGE_BLEED_MM,
    },
  );
  return { alongTopBottom, alongLeftRight, sides };
}

/**
 * The finished sheets. Each draws its own quarter's dominoes (or all of them),
 * with the axes under them, cut off at the page's edge.
 */
export function layOutCircleField(
  model: PlanModel,
  common: CommonLayoutOptions,
  settings: CircleFieldLayoutSettings,
  guideLines: readonly PlanGuideLine[],
): LaidOutLayout {
  const pagination = paginateCircleField(model, common, settings);
  const { scale, numberFontMm } = pagination.capacity;
  const byRowCol = dominoesByRowCol(model);

  const sheets = pagination.pages.map((page): LayoutSheet => {
    const widthMm = page.windowWidthMm * scale;
    const heightMm = page.windowHeightMm * scale;

    // Every domino in the page's circles, by circle and place, keeping only
    // this page's quarter on a quarter page.
    const cells: SheetCell[] = [];
    for (let row = page.rowStart; row < page.rowEnd; row++) {
      for (let col = 0; col < model.cols; col++) {
        const domino = byRowCol[row * model.cols + col];
        if (!domino) continue;
        if (page.batch !== undefined && dominoQuarter(model, domino) !== page.batch) continue;
        cells.push(dominoCell(domino, page.originXMm, page.originYMm, scale));
      }
    }

    // The axes, cut off at the page's edge.
    const guides = guideLines.flatMap((line): SheetLine[] => {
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
      return [{ x1, y1, x2, y2 }];
    });

    return {
      label: page.label,
      widthMm,
      heightMm,
      numberFontMm,
      cells,
      lineGroups: [{ position: "under", color: "#000", widthMm: GUIDE_LINE_MM, lines: guides }],
      edgeNumbers: sheetEdgeNumbers(circlePageNumbers(model, pagination, page), pagination.strips),
    };
  });

  return { sheets };
}
