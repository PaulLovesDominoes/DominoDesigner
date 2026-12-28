import { inchesAndFraction } from "../../../utils/units";
import { escapeHtml, legendHtml, mm, pageHeaderHtml, planDocument } from "../html";
import type { PlanDomino } from "../model";
import type { LayoutPlanOptions } from "./object-model";
import { EDGE_BLEED_MM, type PaginatedLayout } from "./paginate";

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
  page: PaginatedLayout["pages"][number],
  cells: Array<PlanDomino | undefined>,
): string {
  const { scale, numberFontMm } = plan.capacity;
  const { colStartMm, rowStartMm, rowEndMm } = plan.tracks;
  const widthMm = page.windowWidthMm * scale;
  const heightMm = page.windowHeightMm * scale;

  const rects: string[] = [];
  const numbers: string[] = [];

  for (let row = page.rowStart; row < page.rowEnd; row++) {
    for (let col = page.colStart; col < page.colEnd; col++) {
      const domino = cells[row * plan.model.cols + col];
      if (!domino) continue;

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

  // An element that isn't a grid has no division rules and no edges to mark:
  // it is on this one page whole. It draws its own guide lines instead (a
  // circle field's four lines out from the center, where its batches start),
  // under the dominoes, so they show in the spaces between them without
  // crossing any number.
  const guideLines = plan.model.nonGrid?.guideLines;
  if (guideLines) {
    const guides = guideLines.map(
      (line) =>
        `<line x1="${mm((line.x1 - page.originXMm) * scale)}" y1="${mm(
          (line.y1 - page.originYMm) * scale,
        )}" x2="${mm((line.x2 - page.originXMm) * scale)}" y2="${mm((line.y2 - page.originYMm) * scale)}"/>`,
    );
    return svgPage(
      widthMm,
      heightMm,
      `<g stroke="#000" stroke-width="${GUIDE_LINE_MM}">${guides.join("")}</g>` +
        cellsAndNumbers(rects, numbers, numberFontMm),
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
    cellsAndNumbers(rects, numbers, numberFontMm) + `<g stroke="#000">${rules.join("")}</g>`,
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
 */
function svgPage(widthMm: number, heightMm: number, content: string): string {
  const b = EDGE_BLEED_MM;
  const outerW = widthMm + 2 * b;
  const outerH = heightMm + 2 * b;

  return `<svg width="${mm(outerW)}mm" height="${mm(outerH)}mm" viewBox="0 0 ${mm(
    outerW,
  )} ${mm(outerH)}" xmlns="http://www.w3.org/2000/svg">
    <g transform="translate(${mm(b)} ${mm(b)})">${content}</g>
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