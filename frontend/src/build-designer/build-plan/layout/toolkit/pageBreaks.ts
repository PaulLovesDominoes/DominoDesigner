/**
 * Where pages may end along one axis (rows, or columns), and cutting an axis
 * into pages that end only there.
 */

/**
 * How far a page boundary may fall from the requested dominoes-per-page. A page
 * always ends on one of these, so a division is never cut in half by a page
 * break — the counts are the same strings the user picks from.
 */
export const PAGE_BREAK_RULES = ["Major", "Major or minor", "Any"] as const;
export type PageBreakRule = (typeof PAGE_BREAK_RULES)[number];

/**
 * Where a page may end along one axis: after every `step` rows or columns, or
 * only at the row or column numbers in `boundaries` (the joins of an element
 * built in sections, PlanSections).
 */
export type PageBreaks = { step: number } | { boundaries: readonly number[] };

/** How many dominoes a page boundary must be a multiple of. */
export function breakStep(rule: PageBreakRule, major: number, minor: number): number {
  if (rule === "Any") return 1;
  const step = rule === "Major" ? major : Math.min(major, minor);
  return step >= 1 ? Math.floor(step) : 1;
}

/**
 * The pages for an axis whose pages end only at its joins: each page runs to
 * the farthest join that leaves it no more than `perPage` long. A section
 * longer than that gets a page to itself, oversized, so the loop always moves
 * on.
 */
function cutsAtBoundaries(
  total: number,
  perPage: number,
  boundaries: readonly number[],
): Array<[number, number]> {
  const cuts: Array<[number, number]> = [];
  let start = 0;
  // One page per pass, until the last one reaches the end.
  while (start < total) {
    // At least to the next join, so the page is never empty...
    let end = boundaries.find((boundary) => boundary > start) ?? total;
    // ...and on to the farthest join that still fits.
    for (const boundary of boundaries) {
      if (boundary > end && boundary - start <= perPage) end = boundary;
    }
    cuts.push([start, end]);
    start = end;
  }
  return cuts;
}

/**
 * How many dominoes a page holds, given how many fit and how many exist.
 *
 * Rounded **down** to a whole division so a page never cuts one in half, unless
 * the whole axis fits, in which case it takes all of it. With pages ending at
 * joins, the pages differ in length, and this is the longest of them.
 */
export function perPageDown(fits: number, total: number, breaks: PageBreaks): number {
  if (fits >= total) return total;
  if ("boundaries" in breaks) {
    const cuts = cutsAtBoundaries(total, fits, breaks.boundaries);
    return Math.max(...cuts.map(([start, end]) => end - start));
  }
  return Math.max(breaks.step, Math.floor(fits / breaks.step) * breaks.step);
}

/**
 * The other direction: the fewest dominoes a page may hold and still cover
 * `total` in `pageCount` pages, rounded up to a whole division. Used when the
 * page count is already decided and the question is how small the pages may
 * be — rounding down there would let an extra page appear.
 */
export function perPageUp(pageCount: number, total: number, breaks: PageBreaks): number {
  const needed = Math.ceil(total / Math.max(1, pageCount));
  if (needed >= total) return total;
  if ("boundaries" in breaks) {
    // The joins are uneven, so there is no division to round to: try each
    // page length in turn, from the shortest that could possibly do.
    for (let perPage = needed; perPage < total; perPage++) {
      if (cutsAtBoundaries(total, perPage, breaks.boundaries).length <= pageCount) return perPage;
    }
    return total;
  }
  return Math.max(breaks.step, Math.ceil(needed / breaks.step) * breaks.step);
}

/** How many pages `total` dominoes take when each page holds as many of them as fit. */
export function pageCountAt(fits: number, total: number, breaks: PageBreaks): number {
  return pageCuts(total, perPageDown(fits, total, breaks), breaks).length;
}

/**
 * Splits `total` dominoes into page-sized runs, each a whole number of divisions
 * so a page never cuts one in half.
 *
 * `Math.max(step, ...)` is what keeps this making progress when a division is
 * wider than a page will hold: such a page carries one oversized division rather
 * than the loop taking zero columns forever.
 */
export function pageCuts(total: number, perPage: number, breaks: PageBreaks): Array<[number, number]> {
  // Never split what already fits. Without this, rounding down to a whole
  // division would cut a field of 55 columns into 40 + 15 even after the
  // capacity worked out that all 55 fit on the sheet.
  if (perPage >= total) return [[0, total]];
  if ("boundaries" in breaks) return cutsAtBoundaries(total, perPage, breaks.boundaries);

  const { step } = breaks;
  const take = Math.max(step, Math.floor(perPage / step) * step);
  const cuts: Array<[number, number]> = [];
  for (let start = 0; start < total; start += take) {
    cuts.push([start, Math.min(start + take, total)]);
  }
  return cuts;
}
