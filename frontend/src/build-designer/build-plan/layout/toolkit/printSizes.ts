import type { PlanModel } from "../../model";
import type { PageGeometry } from "../../paper";
import type { AxisStrips } from "../sheet";

/**
 * The sizes every layout prints to: how small a number may be and still read,
 * the room each page keeps for its header and edges, and the strips beside a
 * drawing for row and column numbers.
 *
 * ---- Legibility drives capacity, not the other way round ----
 *
 * The number inside each domino is how a builder tells two near-identical
 * colours apart while sorting and checking, so it is never dropped and never
 * shrunk past reading size. That makes the smallest readable cell the *input* to
 * how many dominoes fit on a page, rather than something sacrificed to fit more
 * on.
 */

/** Smallest number height that still reads reliably in print — about 7.4pt. */
export const MIN_NUMBER_FONT_MM = 2.6;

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
export const MAX_CELL_SIZE_MM = 8;

/**
 * The most of a cell's height its number may take up. On a field the cell's
 * width is always what limits the number; on a heck wall, whose cells are
 * wider than they are tall, it is this.
 */
export const NUMBER_HEIGHT_SHARE = 0.7;

/**
 * Room left round the drawing for the page-edge rules.
 *
 * An SVG stroke straddles the line it is drawn on, so an edge rule centered on
 * the boundary loses its outer half to the edge of the drawing. Half the
 * heaviest rule is exactly what it needs on each side. The drawer adds it back
 * round every sheet, so a layout takes it off the page (`drawingRoom`).
 */
export const EDGE_BLEED_MM = 0.6;

/** The size of the row and column numbers printed beside a drawing. */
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

export const NO_STRIPS: AxisStrips = { leftRightMm: 0, topBottomMm: 0 };

/** The strips for numbers up to `highestNumber`, or none when they aren't printed. */
export function stripsFor(numbered: boolean, highestNumber: number): AxisStrips {
  if (!numbered) return NO_STRIPS;
  return {
    // As wide as the highest number.
    leftRightMm: axisNumberLengthMm(highestNumber) + 2 * AXIS_STRIP_PADDING_MM,
    topBottomMm: AXIS_NUMBER_FONT_MM + 2 * AXIS_STRIP_PADDING_MM,
  };
}

/**
 * The room a sheet's drawing has on the page: the printable area less the
 * header, the bleed on every side, and the strips it keeps for numbers.
 */
export function drawingRoom(geometry: PageGeometry, strips: AxisStrips): { widthMm: number; heightMm: number } {
  return {
    widthMm: geometry.printableWidthMm - 2 * EDGE_BLEED_MM - strips.leftRightMm,
    heightMm: geometry.printableHeightMm - HEADER_HEIGHT_MM - 2 * EDGE_BLEED_MM - strips.topBottomMm,
  };
}

/** The number's size: sized to the number, then held back by the cell it has to sit in. */
export function numberFontFor(cellWidthMm: number, cellHeightMm: number, digits: number): number {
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
export function numberSizing(model: PlanModel): { digits: number; minCellWidthMm: number } {
  const highestNumber = model.colors.reduce((n, color) => Math.max(n, color.number), 0);
  const digits = String(Math.max(1, highestNumber)).length;
  return { digits, minCellWidthMm: digits * MIN_NUMBER_FONT_MM * DIGIT_ASPECT + 2 * NUMBER_PADDING_MM };
}
