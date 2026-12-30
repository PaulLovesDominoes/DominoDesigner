import { inchesAndFraction } from "../../../utils/units";
import { escapeHtml, legendHtml, mm, pageHeaderHtml, planDocument } from "../html";
import type { PlanModel } from "../model";
import { pageGeometry } from "../paper";
import type { CommonLayoutOptions } from "./elementLayout";
import type { LaidOutLayout, LayoutSheet, SheetEdgeNumbers, SheetLineGroup } from "./sheet";
import { AXIS_NUMBER_FONT_MM, AXIS_STRIP_PADDING_MM, EDGE_BLEED_MM } from "./toolkit/printSizes";

/**
 * Drawing a laid-out Layout as a printable document: the legend page, then
 * each sheet the element's layout produced.
 *
 * This draws whatever the sheets hold and nothing else. It knows no element
 * type and makes no decisions: which dominoes go on a page, what lines are
 * drawn and where the numbers go were all settled by the layout.
 *
 * Each sheet is drawn as one inline SVG in millimetres. SVG rather than a grid of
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
/** The row and column numbers' color: dark, but lighter than a cell's number. */
const AXIS_LABEL_COLOR = "#444";

function sheetSvg(model: PlanModel, sheet: LayoutSheet): string {
  const { numberFontMm } = sheet;
  const rects: string[] = [];
  const numbers: string[] = [];

  // Every cell, then its number on top.
  for (const cell of sheet.cells) {
    const { x, y, w, h, pivotX, pivotY } = cell;
    const color = model.colors[cell.colorIndex];

    // A turned cell is the same rectangle, turned about where the domino
    // stands. SVG's `rotate(angle cx cy)` does exactly that, so the cell needs
    // no corners worked out. A cell square to the page gets no transform.
    const turned = cell.directionX !== 1 || cell.directionY !== 0;
    const turnAttribute = turned
      ? ` transform="rotate(${mm(
          (Math.atan2(cell.directionY, cell.directionX) * 180) / Math.PI,
        )} ${mm(pivotX)} ${mm(pivotY)})"`
      : "";

    // A gap is outlined so the hole is visible, but with no fill and no number.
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
      const numberX = pivotX + offsetX * cell.directionX - offsetY * cell.directionY;
      const numberY = pivotY + offsetX * cell.directionY + offsetY * cell.directionX;
      numbers.push(
        `<text x="${mm(numberX)}" y="${mm(numberY)}" fill="${color.textColor}">${
          color.number
        }</text>`,
      );
    }
  }

  // Lines under the cells show only in the spaces between them; lines over
  // them cross them.
  const under = sheet.lineGroups.filter((group) => group.position === "under");
  const over = sheet.lineGroups.filter((group) => group.position === "over");

  return svgPage(
    sheet.widthMm,
    sheet.heightMm,
    under.map(lineGroupSvg).join("") +
      cellsAndNumbers(rects, numbers, numberFontMm) +
      over.map(lineGroupSvg).join("") +
      edgeNumbersSvg(sheet.edgeNumbers, sheet.widthMm, sheet.heightMm),
    sheet.edgeNumbers,
  );
}

/**
 * A group of lines as one SVG group. A width given on the group applies to
 * each line that gives none of its own. Widths are written as given, in mm.
 */
function lineGroupSvg(group: SheetLineGroup): string {
  const groupWidth = group.widthMm === undefined ? "" : ` stroke-width="${group.widthMm}"`;
  const lines = group.lines.map(
    (line) =>
      `<line x1="${mm(line.x1)}" y1="${mm(line.y1)}" x2="${mm(line.x2)}" y2="${mm(line.y2)}"${
        line.widthMm === undefined ? "" : ` stroke-width="${line.widthMm}"`
      }/>`,
  );
  return `<g stroke="${group.color}"${groupWidth}>${lines.join("")}</g>`;
}

/**
 * The numbers beside the drawing as SVG text, in the drawing's own coordinates:
 * in the strips beside it, so at negative positions or past its far edges.
 */
function edgeNumbersSvg(edgeNumbers: SheetEdgeNumbers, widthMm: number, heightMm: number): string {
  const { alongTopBottom, alongLeftRight, sides, strips } = edgeNumbers;
  if (alongTopBottom.length === 0 && alongLeftRight.length === 0) return "";
  const stripY = sides.topBottom === "top" ? -strips.topBottomMm / 2 : heightMm + strips.topBottomMm / 2;
  const stripX = sides.leftRight === "left" ? -AXIS_STRIP_PADDING_MM : widthMm + AXIS_STRIP_PADDING_MM;
  const topBottomTexts = alongTopBottom.map(
    (number) => `<text x="${mm(number.centerMm)}" y="${mm(stripY)}">${escapeHtml(number.text)}</text>`,
  );
  const leftRightTexts = alongLeftRight.map(
    (number) => `<text x="${mm(stripX)}" y="${mm(number.centerMm)}">${escapeHtml(number.text)}</text>`,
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

/** The cells, then their numbers on top, as SVG groups. */
function cellsAndNumbers(rects: string[], numbers: string[], numberFontMm: number): string {
  return (
    `<g stroke="#888" stroke-width="${CELL_STROKE_MM}">${rects.join("")}</g>` +
    `<g font-size="${mm(numberFontMm)}" text-anchor="middle" dominant-baseline="central"
         font-family="Arial, sans-serif">${numbers.join("")}</g>`
  );
}

/**
 * One sheet's drawing, `widthMm` by `heightMm` of content, as an SVG.
 *
 * An SVG stroke straddles the line it sits on, so an edge rule would lose its
 * outer half off the side of the drawing. The bleed is room for that half; the
 * content is shifted in by the same amount so the drawing still starts where
 * the layout put it. The layout takes the same allowance off the page, so this
 * cannot push the drawing past the margin.
 *
 * The strips for the numbers go on the given sides of the content, which is
 * shifted over by any on its left or top; the layout takes them off too.
 */
function svgPage(widthMm: number, heightMm: number, content: string, edgeNumbers: SheetEdgeNumbers): string {
  const { strips, sides } = edgeNumbers;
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
 * The element's distances for marking out, as a line under the legend: in the
 * chosen units, with a `||` between every group. Empty when there are none.
 */
function markingsHtml(model: PlanModel, layout: LaidOutLayout, options: CommonLayoutOptions): string {
  const { markings } = model;
  if (!markings || markings.distancesMm.length === 0) return "";

  const metric = options.markingUnits === "Metric";
  const unitName = metric ? "cm" : "inches";
  // Centimeters to one decimal, which is to the millimeter.
  const written = markings.distancesMm.map((distanceMm) =>
    metric ? (distanceMm / 10).toFixed(1) : inchesAndFraction(distanceMm),
  );

  // Whether a new group starts at this distance: where the layout draws a rule
  // before that row, when the distances are one per printed row, or else every
  // groupSize distances.
  const { groupSize } = markings;
  const startsGroup = (index: number) =>
    groupSize === "layoutRowRules" ? (layout.rowRuleBefore?.(index) ?? false) : index % groupSize === 0;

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

export function emitLayoutHtml(model: PlanModel, layout: LaidOutLayout, options: CommonLayoutOptions): string {
  const name = model.ddObjectName;

  const legendPage =
    `<section class="page">${legendHtml(model)}${markingsHtml(model, layout, options)}</section>`;

  const sheetPages = layout.sheets
    .map(
      (sheet) =>
        `<section class="page">${pageHeaderHtml(name, sheet.label)}` +
        `<div class="grid">${sheetSvg(model, sheet)}</div></section>`,
    )
    .join("");

  return planDocument({
    title: `Layout — ${name}`,
    geometry: pageGeometry(options.paper, options.orientation),
    styles: `
      .grid { line-height: 0; }
      svg { display: block; }
      .markings { margin-top: 4mm; font-size: 10pt; line-height: 1.5; }
      .markingsNote { color: #555; }
    `,
    body: legendPage + sheetPages,
  });
}
