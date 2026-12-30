import type { PlanModel } from "../../build-plan/model";
import { pageGeometry } from "../../build-plan/paper";
import type { CommonLayoutOptions } from "../../build-plan/layout/elementLayout";
import type { LaidOutLayout, LayoutSheet, SheetLine } from "../../build-plan/layout/sheet";
import {
  DEFAULT_PAGING_SETTINGS,
  resolveGridCapacity,
  type PagingSettings,
} from "../../build-plan/layout/toolkit/capacity";
import {
  axisNumberingSteps,
  columnNumbersByDomino,
  GRID_STRIP_SIDES,
  NO_AXIS_LABELS,
  rowNumbersByTrack,
  sheetEdgeNumbers,
  type PageAxisLabels,
} from "../../build-plan/layout/toolkit/edgeNumbers";
import {
  dominoesByRowCol,
  gridPageCells,
  gridPages,
  type GridPage,
  type GridPagination,
} from "../../build-plan/layout/toolkit/gridPages";
import { breakStep, pageCuts, type PageBreakRule } from "../../build-plan/layout/toolkit/pageBreaks";
import { drawingRoom, stripsFor } from "../../build-plan/layout/toolkit/printSizes";
import { BORDER_RULE_MM, edgeLines, ruleWidth } from "../../build-plan/layout/toolkit/rules";
import { measureTracks } from "../../build-plan/layout/toolkit/tracks";

/**
 * A heck wall's Layout, worked out: its pages, rules and numbers. The settings
 * panel and the declaration are in printLayout.tsx.
 *
 * Three things set it apart from a field's grid:
 *
 *   - **The rows are staggered like bricks**, so a column is a place along its
 *     row rather than a line across the rows. A column rule would cut through
 *     every other row, so there are only row rules, and a page may end after
 *     any column. Each column's number goes over its dominoes wherever they
 *     stand, which is what makes a dense wall read 1, 2, 2, 3, 3.
 *   - **Row 1 is the bottom row** (PlanModel.rowsCountUp), since a wall is
 *     built up from its trigger board, and it still prints at the bottom of
 *     the page. So a row rule runs along the bottom of the row it comes
 *     before, and the page's bottom edge is the one before its first row.
 *   - **The dominoes lie on their sides**, so a cell is wider than it is tall.
 *     Nothing here needs to know: the capacity is measured off the dominoes.
 */

export interface HeckWallLayoutSettings extends PagingSettings {
  /** Thick rules every this many rows, and thin ones every this many. */
  majorRows: number;
  minorRows: number;
  rowBreak: PageBreakRule;
}

export const DEFAULT_HECK_WALL_LAYOUT_SETTINGS: HeckWallLayoutSettings = {
  majorRows: 10,
  minorRows: 5,
  rowBreak: "Major or minor",
  ...DEFAULT_PAGING_SETTINGS,
};

/** How thick the rule before this plan row is, or 0 for none. */
function rowRuleWidth(settings: HeckWallLayoutSettings, row: number): number {
  return ruleWidth(row, settings.majorRows, settings.minorRows);
}

export function paginateHeckWall(
  model: PlanModel,
  common: CommonLayoutOptions,
  settings: HeckWallLayoutSettings,
): GridPagination {
  const geometry = pageGeometry(common.paper, common.orientation);
  const tracks = measureTracks(model);
  const strips = stripsFor(common.numberRowsAndColumns, model.rows);

  // A page may end after any column, since there are no column divisions.
  const colBreaks = { step: 1 };
  const rowBreaks = { step: breakStep(settings.rowBreak, settings.majorRows, settings.minorRows) };
  const capacity = resolveGridCapacity(
    model,
    tracks,
    drawingRoom(geometry, strips),
    settings,
    colBreaks,
    rowBreaks,
  );

  const colRuns = pageCuts(model.cols, capacity.colsPerPage, colBreaks);
  const rowRuns = pageCuts(model.rows, capacity.rowsPerPage, rowBreaks);
  return { geometry, capacity, tracks, strips, pages: gridPages(tracks, rowRuns, colRuns) };
}

/**
 * A page's numbers. The columns have no divisions, so they are numbered as if
 * divided every so often; the rows at their divisions and in halvings between.
 */
export function heckWallPageNumbers(
  model: PlanModel,
  settings: HeckWallLayoutSettings,
  pagination: GridPagination,
  page: GridPage,
): PageAxisLabels {
  const { strips, tracks } = pagination;
  if (strips.topBottomMm === 0 && strips.leftRightMm === 0) return NO_AXIS_LABELS;
  const { scale } = pagination.capacity;
  const columns = columnNumbersByDomino(model, page, scale, strips, {
    isDivision: () => false,
    steps: axisNumberingSteps(false, 0, 0),
  });
  const rows = rowNumbersByTrack(tracks, page, scale, {
    isDivision: (row) => rowRuleWidth(settings, row) > 0,
    steps: axisNumberingSteps(true, settings.majorRows, settings.minorRows),
  });
  return { alongTopBottom: columns, alongLeftRight: rows, sides: GRID_STRIP_SIDES };
}

export function layOutHeckWall(
  model: PlanModel,
  common: CommonLayoutOptions,
  settings: HeckWallLayoutSettings,
): LaidOutLayout {
  const pagination = paginateHeckWall(model, common, settings);
  const { scale, numberFontMm } = pagination.capacity;
  const { rowEndMm } = pagination.tracks;
  const byRowCol = dominoesByRowCol(model);
  const rowEdge = (row: number) => Math.max(BORDER_RULE_MM, rowRuleWidth(settings, row));

  const sheets = pagination.pages.map((page): LayoutSheet => {
    const widthMm = page.windowWidthMm * scale;
    const heightMm = page.windowHeightMm * scale;

    // Each row rule goes along the bottom edge of the row it comes before,
    // since the rows count up the page.
    const rules: SheetLine[] = [];
    for (let row = page.rowStart + 1; row < page.rowEnd; row++) {
      const width = rowRuleWidth(settings, row);
      if (!width) continue;
      const y = (rowEndMm[row] - page.originYMm) * scale;
      rules.push({ x1: 0, y1: y, x2: widthMm, y2: y, widthMm: width });
    }
    // The side edges are only the outline. The top edge is the one after the
    // page's last row, and the bottom the one before its first.
    rules.push(
      ...edgeLines(widthMm, heightMm, {
        left: BORDER_RULE_MM,
        right: BORDER_RULE_MM,
        top: rowEdge(page.rowEnd),
        bottom: rowEdge(page.rowStart),
      }),
    );

    return {
      label: page.label,
      widthMm,
      heightMm,
      numberFontMm,
      cells: gridPageCells(model, byRowCol, page, scale),
      lineGroups: [{ position: "over", color: "#000", lines: rules }],
      edgeNumbers: sheetEdgeNumbers(heckWallPageNumbers(model, settings, pagination, page), pagination.strips),
    };
  });

  return { sheets, rowRuleBefore: (row) => rowRuleWidth(settings, row) > 0 };
}
