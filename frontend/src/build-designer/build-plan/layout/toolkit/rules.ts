import type { SheetLine } from "../sheet";

/**
 * The lines a layout draws: division rules and edges, and cutting a line off
 * at a page's edge.
 */

export const MAJOR_RULE_MM = 1.0;
export const MINOR_RULE_MM = 0.35;
/** A drawing's own outline, where no division falls on it. */
export const BORDER_RULE_MM = 0.5;
/** Guide lines under the cells; thinner than any division rule. */
export const GUIDE_LINE_MM = 0.3;

/**
 * How thick the rule before this row or column is, when there is a major
 * division every `major` and a minor one every `minor`, or 0 for an ordinary
 * cell edge. Major wins where a boundary is both, which is why it is tested
 * first.
 */
export function ruleWidth(index: number, major: number, minor: number): number {
  if (major >= 1 && index % Math.floor(major) === 0) return MAJOR_RULE_MM;
  if (minor >= 1 && index % Math.floor(minor) === 0) return MINOR_RULE_MM;
  return 0;
}

/**
 * The four edges of a drawing `widthMm` by `heightMm`, each at its own weight.
 *
 * Each edge carries the weight of any division landing on it, so a template
 * ending exactly at the edge of a sheet says so — the whole point being to show
 * a builder that it does not continue overleaf. All four rather than only the
 * trailing pair: the right edge of one sheet and the left edge of the next are
 * the *same* boundary, and they have to match when the sheets are laid side by
 * side.
 */
export function edgeLines(
  widthMm: number,
  heightMm: number,
  weights: { left: number; right: number; top: number; bottom: number },
): SheetLine[] {
  return [
    { x1: 0, y1: 0, x2: 0, y2: heightMm, widthMm: weights.left },
    { x1: widthMm, y1: 0, x2: widthMm, y2: heightMm, widthMm: weights.right },
    { x1: 0, y1: 0, x2: widthMm, y2: 0, widthMm: weights.top },
    { x1: 0, y1: heightMm, x2: widthMm, y2: heightMm, widthMm: weights.bottom },
  ];
}

/**
 * The part of a line from (x1, y1) to (x2, y2) inside the rectangle from (0, 0)
 * to (width, height), or null if none of it is.
 *
 * The line's points are (x1, y1) + t · (dx, dy) for t from 0 to 1. Each of the
 * rectangle's four edges keeps a range of t, and what is left after all four is
 * the part inside.
 */
export function clipSegmentToRect(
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
