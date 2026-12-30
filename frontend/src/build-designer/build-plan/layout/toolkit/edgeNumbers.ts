import type { PlanModel } from "../../model";
import type { AxisStrips, SheetEdgeNumbers, StripSides } from "../sheet";
import { numberingSteps, placeAxisLabels, type AxisPlace, type PlacedAxisLabel } from "./axisLabels";
import type { GridPage } from "./gridPages";
import { AXIS_NUMBER_FONT_MM, axisNumberLengthMm, EDGE_BLEED_MM } from "./printSizes";
import type { Tracks } from "./tracks";

/**
 * Row and column numbers beside a page's drawing: where they go, and turning
 * them into what a sheet carries.
 */

/** The least space between two row or column numbers. */
export const AXIS_LABEL_GAP_MM = 0.8;

/**
 * How far apart the numbers are counted where there are no regular divisions
 * (an element built in sections, or staggered columns): as if divided this
 * often, so the 10s, then the 5s, then every one.
 */
export const IRREGULAR_NUMBERING_SPACING = 20;

/**
 * The finer steps the numbers go in along an axis: halvings of the closest
 * divisions, or as if divided every IRREGULAR_NUMBERING_SPACING when they
 * aren't regular.
 */
export function axisNumberingSteps(regular: boolean, major: number, minor: number): number[] {
  if (!regular) return numberingSteps(IRREGULAR_NUMBERING_SPACING);
  const spacings = [major, minor].filter((spacing) => spacing >= 1);
  return numberingSteps(spacings.length > 0 ? Math.min(...spacings) : IRREGULAR_NUMBERING_SPACING);
}

/** Rows down the left, columns across the top: a grid page's numbers. */
export const GRID_STRIP_SIDES: StripSides = { leftRight: "left", topBottom: "top" };

/**
 * The numbers one page prints beside its drawing, each placed in printed mm
 * from the drawing's top-left corner, and which sides they go on. Both lists
 * are empty when there are none to print.
 */
export interface PageAxisLabels {
  alongTopBottom: PlacedAxisLabel[];
  alongLeftRight: PlacedAxisLabel[];
  sides: StripSides;
}

export const NO_AXIS_LABELS: PageAxisLabels = {
  alongTopBottom: [],
  alongLeftRight: [],
  sides: GRID_STRIP_SIDES,
};

/** What a sheet carries for its numbers: each printed from 1, in its strips. */
export function sheetEdgeNumbers(labels: PageAxisLabels, strips: AxisStrips): SheetEdgeNumbers {
  return {
    strips,
    sides: labels.sides,
    alongTopBottom: labels.alongTopBottom.map((label) => ({
      centerMm: label.centerMm,
      text: String(label.index + 1),
    })),
    alongLeftRight: labels.alongLeftRight.map((label) => ({
      centerMm: label.centerMm,
      text: String(label.index + 1),
    })),
  };
}

/** Where an axis is divided, and the finer steps it is numbered in between (AxisLabelSettings). */
export interface AxisNumbering {
  isDivision(index: number): boolean;
  isMajorDivision?(index: number): boolean;
  steps: readonly number[];
}

/**
 * A grid page's column numbers across the top: one place for every domino on
 * the page, so a column standing in two places across it (a heck wall's) can
 * be numbered over each.
 */
export function columnNumbersByDomino(
  model: PlanModel,
  page: GridPage,
  scale: number,
  strips: AxisStrips,
  numbering: AxisNumbering,
): PlacedAxisLabel[] {
  const widthMm = page.windowWidthMm * scale;
  const columnPlaces: AxisPlace[] = [];
  // Every domino within the page's rows and columns.
  for (const domino of model.dominoes) {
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
  return placeAxisLabels(columnPlaces, {
    pageStart: page.colStart,
    isDivision: numbering.isDivision,
    isMajorDivision: numbering.isMajorDivision,
    steps: numbering.steps,
    labelLengthMm: (col) => axisNumberLengthMm(col + 1),
    gapMm: AXIS_LABEL_GAP_MM,
    // The first number may reach into the empty corner above the row numbers.
    minMm: -strips.leftRightMm,
    maxMm: widthMm + EDGE_BLEED_MM,
  });
}

/** A grid page's row numbers down the left: one place each, skipping any row with no dominoes. */
export function rowNumbersByTrack(
  tracks: Tracks,
  page: GridPage,
  scale: number,
  numbering: AxisNumbering,
): PlacedAxisLabel[] {
  const { rowStartMm, rowEndMm } = tracks;
  const heightMm = page.windowHeightMm * scale;
  const rowPlaces: AxisPlace[] = [];
  // Every row on the page that holds dominoes.
  for (let row = page.rowStart; row < page.rowEnd; row++) {
    if (rowEndMm[row] <= rowStartMm[row]) continue;
    rowPlaces.push({
      index: row,
      startMm: (rowStartMm[row] - page.originYMm) * scale,
      endMm: (rowEndMm[row] - page.originYMm) * scale,
      order: row,
    });
  }
  return placeAxisLabels(rowPlaces, {
    pageStart: page.rowStart,
    isDivision: numbering.isDivision,
    isMajorDivision: numbering.isMajorDivision,
    steps: numbering.steps,
    // A row number is stacked down the edge, so what it takes up is its height.
    labelLengthMm: () => AXIS_NUMBER_FONT_MM,
    gapMm: AXIS_LABEL_GAP_MM,
    minMm: -EDGE_BLEED_MM,
    maxMm: heightMm + EDGE_BLEED_MM,
  });
}
