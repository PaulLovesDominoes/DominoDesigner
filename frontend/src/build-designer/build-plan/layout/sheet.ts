/**
 * What a layout hands the drawer: finished sheets, each a list of things to
 * draw in printed millimetres. Every element's layout produces these, however
 * it works out what goes where, and emitHtml.ts draws them without knowing
 * which element they came from.
 *
 * Every position is in printed mm from the top-left corner of the sheet's
 * drawing, y down, already scaled. The strips of numbers beside the drawing
 * are outside that rectangle, at negative positions or past its far edges.
 *
 * A layout that needs a kind of mark this doesn't have yet adds it here and to
 * the drawer. That changes no other layout.
 *
 * Only types live here, so any module may import it.
 */

/** One domino's cell: its rectangle before it is turned, and the turn. */
export interface SheetCell {
  /** The unturned rectangle's top-left corner, and its size. */
  x: number;
  y: number;
  w: number;
  h: number;
  /**
   * Which way it faces, a unit vector in the same y-down terms: (1, 0) for a
   * cell square to the page. The rectangle is turned to face this way about
   * (`pivotX`, `pivotY`).
   */
  directionX: number;
  directionY: number;
  pivotX: number;
  pivotY: number;
  /** Index into PlanModel.colors, or -1 for a gap: outlined, with no fill and no number. */
  colorIndex: number;
}

/** A straight line. Its width, when given, is in mm and overrides its group's. */
export interface SheetLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  widthMm?: number;
}

/** Lines drawn together, all under the cells or all over them. */
export interface SheetLineGroup {
  /** Under the cells (showing only in the spaces between them), or over them. */
  position: "under" | "over";
  /** An SVG color, such as "#000". */
  color: string;
  /** The width of every line that doesn't give its own. */
  widthMm?: number;
  lines: SheetLine[];
}

/**
 * The room kept beside a drawing for numbers: one strip down its left or
 * right side, and one along its top or bottom. Nothing when there are none.
 */
export interface AxisStrips {
  /** The width of the strip down the left or right side. */
  leftRightMm: number;
  /** The height of the strip along the top or bottom. */
  topBottomMm: number;
}

/** Which side of the drawing each strip is on. */
export interface StripSides {
  leftRight: "left" | "right";
  topBottom: "top" | "bottom";
}

/** One number in a strip, centered this far along it. */
export interface EdgeNumber {
  centerMm: number;
  text: string;
}

/** The numbers beside a sheet's drawing, and the strips they are printed in. */
export interface SheetEdgeNumbers {
  strips: AxisStrips;
  sides: StripSides;
  /** Centered across, in the strip along the top or bottom. */
  alongTopBottom: EdgeNumber[];
  /** Centered down, in the strip down the side. */
  alongLeftRight: EdgeNumber[];
}

/** One printed page of layout. */
export interface LayoutSheet {
  /** Its header line, after the element's name. */
  label: string;
  /** The drawing's printed size, not counting the strips. */
  widthMm: number;
  heightMm: number;
  /** The size of the colour numbers in the cells; none are drawn at 0. */
  numberFontMm: number;
  cells: SheetCell[];
  lineGroups: SheetLineGroup[];
  edgeNumbers: SheetEdgeNumbers;
}

/** Everything a layout produces for the drawer. */
export interface LaidOutLayout {
  sheets: LayoutSheet[];
  /**
   * Whether the layout draws a row rule before this plan row. The legend reads
   * it to group the element's markings along the rules (LayoutMarkings'
   * "layoutRowRules"). Absent when the layout draws no row rules.
   */
  rowRuleBefore?(planRow: number): boolean;
}
