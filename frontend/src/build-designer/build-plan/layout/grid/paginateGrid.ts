import type { PlanModel, PlanSections } from "../../model";
import { pageGeometry } from "../../paper";
import type { CommonLayoutOptions } from "../elementLayout";
import type { LaidOutLayout, LayoutSheet, SheetLine } from "../sheet";
import { DEFAULT_PAGING_SETTINGS, resolveGridCapacity, type PagingSettings } from "../toolkit/capacity";
import {
  axisNumberingSteps,
  columnNumbersByDomino,
  GRID_STRIP_SIDES,
  NO_AXIS_LABELS,
  rowNumbersByTrack,
  sheetEdgeNumbers,
  type PageAxisLabels,
} from "../toolkit/edgeNumbers";
import {
  dominoesByRowCol,
  gridPageCells,
  gridPages,
  type GridPage,
  type GridPagination,
} from "../toolkit/gridPages";
import { breakStep, pageCuts, type PageBreakRule, type PageBreaks } from "../toolkit/pageBreaks";
import { drawingRoom, stripsFor } from "../toolkit/printSizes";
import { BORDER_RULE_MM, edgeLines, MAJOR_RULE_MM, MINOR_RULE_MM, ruleWidth } from "../toolkit/rules";
import { measureTracks } from "../toolkit/tracks";

/**
 * The grid Layout: an element printed as rows and columns square to the page
 * (a field, a fall wall), cut into pages of whole divisions, with thick and
 * thin rules marking them and the rows and columns numbered down the left and
 * across the top.
 *
 * The divisions are every so many rows and columns, as the settings say, or
 * the joins between the pieces an element is built as (a fall wall's walls,
 * PlanModel.sections). At the joins the thick rules are the joins themselves,
 * and the thin ones fall every so many rows and dominoes after each join.
 */

export interface GridLayoutSettings extends PagingSettings {
  /** Thick rules every this many rows / dominoes. Unused at joins, which are the thick rules there. */
  majorRows: number;
  majorCols: number;
  /** Thin rules every this many; at joins, counted afresh from each join. */
  minorRows: number;
  minorCols: number;
  rowBreak: PageBreakRule;
  colBreak: PageBreakRule;
}

/**
 * A 20-domino template is the common case, so the major column division is one
 * template.
 *
 * Columns break on Major and rows only on Major or minor, and the difference is
 * deliberate: a page ending part-way through a template means carrying a
 * half-loaded template across a page turn, which is the very friction batching
 * exists to remove. A row is not a template, so there is nothing to straddle and
 * the looser rule just wastes less paper. The manual counts are only a starting
 * point for someone switching Automatic off.
 */
export const DEFAULT_GRID_LAYOUT_SETTINGS: GridLayoutSettings = {
  majorRows: 10,
  minorRows: 5,
  majorCols: 20,
  minorCols: 10,
  rowBreak: "Major or minor",
  colBreak: "Major",
  ...DEFAULT_PAGING_SETTINGS,
};

/**
 * The same at the joins, where only the thin rules have counts. They are
 * chosen to suit a default fall wall of pro dominoes.
 */
export const DEFAULT_GRID_AT_JOINS_SETTINGS: GridLayoutSettings = {
  ...DEFAULT_GRID_LAYOUT_SETTINGS,
  minorRows: 6,
  minorCols: 5,
};

/** Where the grid's divisions fall: as the settings say, or at the element's joins. */
export type GridDivisions = "settings" | "joins";

/** The joins the divisions fall at, or undefined when they come from the settings. */
function joinsOf(model: PlanModel, divideAt: GridDivisions): PlanSections | undefined {
  return divideAt === "joins" ? model.sections : undefined;
}

/** A minor count as a whole number of rows or dominoes, at least one. */
function minorStep(minor: number): number {
  return Math.max(1, Math.floor(minor));
}

/** The thin rules between joins: every `minor` after each join, up to the next. */
function minorsBetweenJoins(boundaries: readonly number[], minor: number): number[] {
  const step = minorStep(minor);
  const minors: number[] = [];
  // Each section, from its join to the next.
  for (let i = 0; i + 1 < boundaries.length; i++) {
    for (let at = boundaries[i] + step; at < boundaries[i + 1]; at += step) minors.push(at);
  }
  return minors;
}

/** How thick the rule at `at` is, with joins: thick at a join, thin every `minor` after one. */
function ruleWidthBetweenJoins(boundaries: readonly number[], minor: number, at: number): number {
  if (boundaries.includes(at)) return MAJOR_RULE_MM;
  // The join this row or column comes after, and how far past it it is.
  const sectionStart = boundaries.reduce((start, boundary) => (boundary < at ? boundary : start), 0);
  return (at - sectionStart) % minorStep(minor) === 0 ? MINOR_RULE_MM : 0;
}

/**
 * Where a page may end along one axis. At the joins, Major means only at a
 * join, and Major or minor at a join or a thin rule after one.
 */
function pageBreaks(
  boundaries: readonly number[] | undefined,
  rule: PageBreakRule,
  major: number,
  minor: number,
): PageBreaks {
  if (boundaries && rule === "Major") return { boundaries };
  if (boundaries && rule === "Major or minor") {
    const withMinors = [...boundaries, ...minorsBetweenJoins(boundaries, minor)];
    return { boundaries: withMinors.sort((a, b) => a - b) };
  }
  return { step: breakStep(rule, major, minor) };
}

/**
 * How thick the rule before this plan row is: at the joins and between them,
 * or every so many rows as the settings say.
 */
export function gridRowRuleWidth(
  model: PlanModel,
  settings: GridLayoutSettings,
  divideAt: GridDivisions,
  row: number,
): number {
  const joins = joinsOf(model, divideAt);
  if (joins) return ruleWidthBetweenJoins(joins.rowBoundaries, settings.minorRows, row);
  return ruleWidth(row, settings.majorRows, settings.minorRows);
}

/** The same for the rule before this plan column. */
export function gridColRuleWidth(
  model: PlanModel,
  settings: GridLayoutSettings,
  divideAt: GridDivisions,
  col: number,
): number {
  const joins = joinsOf(model, divideAt);
  if (joins) return ruleWidthBetweenJoins(joins.colBoundaries, settings.minorCols, col);
  return ruleWidth(col, settings.majorCols, settings.minorCols);
}

export function paginateGrid(
  model: PlanModel,
  common: CommonLayoutOptions,
  settings: GridLayoutSettings,
  divideAt: GridDivisions,
): GridPagination {
  const geometry = pageGeometry(common.paper, common.orientation);
  const tracks = measureTracks(model);
  const strips = stripsFor(common.numberRowsAndColumns, model.rows);
  const joins = joinsOf(model, divideAt);

  const colBreaks = pageBreaks(joins?.colBoundaries, settings.colBreak, settings.majorCols, settings.minorCols);
  const rowBreaks = pageBreaks(joins?.rowBoundaries, settings.rowBreak, settings.majorRows, settings.minorRows);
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
 * A page's row and column numbers. Every division is always numbered, and
 * between them the numbers go in halvings of the closest divisions; at joins,
 * which are uneven, as if divided every so often.
 */
export function gridPageNumbers(
  model: PlanModel,
  settings: GridLayoutSettings,
  divideAt: GridDivisions,
  pagination: GridPagination,
  page: GridPage,
): PageAxisLabels {
  const { strips, tracks } = pagination;
  if (strips.topBottomMm === 0 && strips.leftRightMm === 0) return NO_AXIS_LABELS;
  const { scale } = pagination.capacity;
  const regular = joinsOf(model, divideAt) === undefined;
  const columns = columnNumbersByDomino(model, page, scale, strips, {
    isDivision: (col) => gridColRuleWidth(model, settings, divideAt, col) > 0,
    isMajorDivision: (col) => gridColRuleWidth(model, settings, divideAt, col) === MAJOR_RULE_MM,
    steps: axisNumberingSteps(regular, settings.majorCols, settings.minorCols),
  });
  const rows = rowNumbersByTrack(tracks, page, scale, {
    isDivision: (row) => gridRowRuleWidth(model, settings, divideAt, row) > 0,
    isMajorDivision: (row) => gridRowRuleWidth(model, settings, divideAt, row) === MAJOR_RULE_MM,
    steps: axisNumberingSteps(regular, settings.majorRows, settings.minorRows),
  });
  return { alongTopBottom: columns, alongLeftRight: rows, sides: GRID_STRIP_SIDES };
}

/** The grid's finished sheets. */
export function layOutGrid(
  model: PlanModel,
  common: CommonLayoutOptions,
  settings: GridLayoutSettings,
  divideAt: GridDivisions,
): LaidOutLayout {
  const pagination = paginateGrid(model, common, settings, divideAt);
  const { scale, numberFontMm } = pagination.capacity;
  const { colStartMm, rowStartMm } = pagination.tracks;
  const byRowCol = dominoesByRowCol(model);
  const colRule = (col: number) => gridColRuleWidth(model, settings, divideAt, col);
  const rowRule = (row: number) => gridRowRuleWidth(model, settings, divideAt, row);

  const sheets = pagination.pages.map((page): LayoutSheet => {
    const widthMm = page.windowWidthMm * scale;
    const heightMm = page.windowHeightMm * scale;

    // Division rules *inside* this page. Counted from the whole plan's origin,
    // so the thick rules land on the same numbers the page header prints.
    const rules: SheetLine[] = [];
    for (let col = page.colStart + 1; col < page.colEnd; col++) {
      const width = colRule(col);
      if (!width) continue;
      const x = (colStartMm[col] - page.originXMm) * scale;
      rules.push({ x1: x, y1: 0, x2: x, y2: heightMm, widthMm: width });
    }
    // Each row rule goes along the top edge of the row it comes before.
    for (let row = page.rowStart + 1; row < page.rowEnd; row++) {
      const width = rowRule(row);
      if (!width) continue;
      const y = (rowStartMm[row] - page.originYMm) * scale;
      rules.push({ x1: 0, y1: y, x2: widthMm, y2: y, widthMm: width });
    }
    // The four edges, each at its division's weight where one falls on it, or
    // as the grid's outline where none does.
    rules.push(
      ...edgeLines(widthMm, heightMm, {
        left: Math.max(BORDER_RULE_MM, colRule(page.colStart)),
        right: Math.max(BORDER_RULE_MM, colRule(page.colEnd)),
        top: Math.max(BORDER_RULE_MM, rowRule(page.rowStart)),
        bottom: Math.max(BORDER_RULE_MM, rowRule(page.rowEnd)),
      }),
    );

    return {
      label: page.label,
      widthMm,
      heightMm,
      numberFontMm,
      cells: gridPageCells(model, byRowCol, page, scale),
      lineGroups: [{ position: "over", color: "#000", lines: rules }],
      edgeNumbers: sheetEdgeNumbers(
        gridPageNumbers(model, settings, divideAt, pagination, page),
        pagination.strips,
      ),
    };
  });

  return { sheets, rowRuleBefore: (row) => rowRule(row) > 0 };
}
