/**
 * Choosing which row or column numbers to print along one edge of a Layout
 * page, and where.
 *
 * Pure arithmetic in printed millimetres, measured along the edge from the
 * grid's start. It knows nothing about element types: the caller says where
 * each row's or column's dominoes stand, and where the divisions are.
 *
 * The numbers go on in levels, and **a level is printed whole or not at all**,
 * which is what keeps the numbering regular:
 *
 *   - Level 0 is every division, plus the page's first row or column. Always
 *     printed, except one that would crowd a number already placed. Major
 *     divisions go on before the rest, so where a thin rule sits right beside
 *     a thick one, the thin one's number gives way.
 *   - Each further level is a step (numberingSteps), counted from the latest
 *     division: with divisions every 10, the 5s, then every one.
 *   - A level whose numbers would crowd each other is left out, and so is every
 *     finer level after it.
 *
 * Two more rules, for a column standing in more than one place:
 *
 *   - **One number per place a column stands.** A heck wall's staggered rows
 *     put a column's dominoes in two places across the page, so it gets a
 *     number over each. Two places with the same number become one where their
 *     dominoes mostly overlap: that is a heck wall's single "1" at its left
 *     end. Where any column's two numbers would crowd each other, the whole
 *     page numbers only the first of each column's places along the edge
 *     instead, so every number still stands over a domino of its own and marks
 *     the start of its column.
 *   - **Numbers sharing a place.** Two different numbers over dominoes that
 *     mostly overlap (a heck wall's right end) are one place: they take the
 *     coarser level of the two, don't count as crowding that level, and the
 *     earlier row's number goes first, the other only if it fits.
 */

/**
 * The finer steps to number at between divisions `divisionSpacing` apart:
 * halving while it halves evenly, then every one. 10 gives [5, 1]; 20 gives
 * [10, 5, 1].
 */
export function numberingSteps(divisionSpacing: number): number[] {
  const steps: number[] = [];
  let step = Math.max(1, Math.floor(divisionSpacing));
  // Halve for as long as the halves are whole.
  while (step % 2 === 0) {
    step /= 2;
    steps.push(step);
  }
  if (steps[steps.length - 1] !== 1) steps.push(1);
  return steps;
}

/** Where one row's or column's dominoes stand along the edge. */
export interface AxisPlace {
  /** The plan row or column, from 0. The printed number is one more. */
  index: number;
  /** Where the dominoes start and end along the edge. */
  startMm: number;
  endMm: number;
  /** The plan row the dominoes are in (or the row itself): earlier rows go first. */
  order: number;
}

/** A number to print: which row or column, and where its middle goes. */
export interface PlacedAxisLabel {
  index: number;
  centerMm: number;
}

/** What placeAxisLabels needs besides the places. */
export interface AxisLabelSettings {
  /** The page's first row or column. */
  pageStart: number;
  /** Whether a division starts at this index. The plan's start always counts as one. */
  isDivision: (index: number) => boolean;
  /** Whether a major division starts at this index; these are numbered first. None, if left out. */
  isMajorDivision?: (index: number) => boolean;
  /** The finer levels' steps, ending with 1 (numberingSteps). */
  steps: readonly number[];
  /** How much of the edge a number takes up. */
  labelLengthMm: (index: number) => number;
  /** The least space kept between two numbers. */
  gapMm: number;
  /** A number is moved inward rather than printed past either end. */
  minMm: number;
  maxMm: number;
}

/** One possible number, after places have been merged. */
interface Candidate {
  index: number;
  centerMm: number;
  startMm: number;
  endMm: number;
  order: number;
  level: number;
  /** Set on the earlier of two numbers sharing a place, pointing at the later. */
  sharesPlaceWith?: Candidate;
}

/** Whether two spans overlap by more than half the narrower one. */
function mostlyOverlap(aStartMm: number, aEndMm: number, bStartMm: number, bEndMm: number): boolean {
  const overlapMm = Math.min(aEndMm, bEndMm) - Math.max(aStartMm, bStartMm);
  return overlapMm > Math.min(aEndMm - aStartMm, bEndMm - bStartMm) / 2;
}

/** The level each index's number is on: 0 for a division or the page's first. */
function levelFinder(settings: AxisLabelSettings): (index: number) => number {
  const isDivision = (index: number) => index === 0 || settings.isDivision(index);
  return (index) => {
    if (index === settings.pageStart || isDivision(index)) return 0;
    // Counted from the latest division at or before it.
    let latestDivision = index;
    while (latestDivision > 0 && !isDivision(latestDivision)) latestDivision--;
    const fromDivision = index - latestDivision;
    const stepIndex = settings.steps.findIndex((step) => fromDivision % step === 0);
    return stepIndex < 0 ? settings.steps.length : stepIndex + 1;
  };
}

/**
 * One candidate per place a number stands, with places that mostly overlap
 * merged into one. Sorted along the edge. If any number's places would crowd
 * each other, every number keeps only its first place along the edge.
 */
function mergePlaces(places: readonly AxisPlace[], settings: AxisLabelSettings): Candidate[] {
  const levelOf = levelFinder(settings);

  // Every row's or column's places.
  const placesByIndex = new Map<number, AxisPlace[]>();
  for (const place of places) {
    const list = placesByIndex.get(place.index);
    if (list) list.push(place);
    else placesByIndex.set(place.index, [place]);
  }

  const candidatesByIndex = new Map<number, Candidate[]>();
  let anyPlacesCrowd = false;
  // Each row or column in turn.
  for (const [index, list] of placesByIndex) {
    const crowdingMm = settings.labelLengthMm(index) + settings.gapMm;
    const level = levelOf(index);
    list.sort((a, b) => a.startMm + a.endMm - (b.startMm + b.endMm));
    const merged: Candidate[] = [];
    let current: Candidate | undefined;
    // Walk its places along the edge, joining each to the last where they mostly overlap.
    for (const place of list) {
      const centerMm = (place.startMm + place.endMm) / 2;
      if (current && mostlyOverlap(current.startMm, current.endMm, place.startMm, place.endMm)) {
        current.startMm = Math.min(current.startMm, place.startMm);
        current.endMm = Math.max(current.endMm, place.endMm);
        current.order = Math.min(current.order, place.order);
        current.centerMm = (current.startMm + current.endMm) / 2;
        continue;
      }
      if (current && centerMm - current.centerMm < crowdingMm) anyPlacesCrowd = true;
      current = { index, centerMm, startMm: place.startMm, endMm: place.endMm, order: place.order, level };
      merged.push(current);
    }
    candidatesByIndex.set(index, merged);
  }

  const candidates: Candidate[] = [];
  // Each row's or column's candidates: all of them, or only the first along
  // the edge (they are already in that order).
  for (const merged of candidatesByIndex.values()) {
    if (anyPlacesCrowd) candidates.push(merged[0]);
    else candidates.push(...merged);
  }
  return candidates.sort((a, b) => a.centerMm - b.centerMm);
}

/** Neighbors over mostly the same dominoes share a place, and its coarser level. */
function linkSharedPlaces(candidates: Candidate[]): void {
  // Each neighboring pair along the edge.
  for (let i = 1; i < candidates.length; i++) {
    const before = candidates[i - 1];
    const after = candidates[i];
    if (!mostlyOverlap(before.startMm, before.endMm, after.startMm, after.endMm)) continue;
    const level = Math.min(before.level, after.level);
    before.level = level;
    after.level = level;
    const [earlier, later] = before.order <= after.order ? [before, after] : [after, before];
    earlier.sharesPlaceWith = later;
  }
}

/** The numbers to print along one edge, sorted along it. */
export function placeAxisLabels(
  places: readonly AxisPlace[],
  settings: AxisLabelSettings,
): PlacedAxisLabel[] {
  const candidates = mergePlaces(places, settings);
  linkSharedPlaces(candidates);

  /** Where a number goes once moved inside the ends, and the stretch it covers. */
  const spanOf = (candidate: Candidate) => {
    const lengthMm = settings.labelLengthMm(candidate.index);
    const centerMm = Math.min(
      Math.max(candidate.centerMm, settings.minMm + lengthMm / 2),
      settings.maxMm - lengthMm / 2,
    );
    return { centerMm, startMm: centerMm - lengthMm / 2, endMm: centerMm + lengthMm / 2 };
  };
  const crowd = (a: { startMm: number; endMm: number }, b: { startMm: number; endMm: number }) =>
    a.startMm < b.endMm + settings.gapMm && b.startMm < a.endMm + settings.gapMm;

  const placed: Array<PlacedAxisLabel & { startMm: number; endMm: number }> = [];
  /** Keeps a number unless it crowds one already kept. */
  const tryPlace = (candidate: Candidate) => {
    const span = spanOf(candidate);
    if (!placed.some((other) => crowd(span, other))) placed.push({ index: candidate.index, ...span });
  };

  const deepestLevel = settings.steps.length;
  // Each level in turn, coarsest first.
  for (let level = 0; level <= deepestLevel; level++) {
    const atLevel = candidates.filter((candidate) => candidate.level === level);
    // A later number sharing a place stands aside: it neither counts against
    // the level nor goes before the earlier one.
    const sharing = new Set(atLevel.flatMap((candidate) => candidate.sharesPlaceWith ?? []));
    const leading = atLevel.filter((candidate) => !sharing.has(candidate));

    // Past level 0, the level is printed only if none of its numbers crowd
    // each other; otherwise it and every finer level are left out.
    if (level > 0) {
      const spans = leading.map(spanOf);
      const crowded = spans.some((span, i) => i > 0 && crowd(spans[i - 1], span));
      if (crowded) break;
    }

    // Place them: the page's first, then major divisions, then earlier rows.
    const isMajor = (candidate: Candidate) => settings.isMajorDivision?.(candidate.index) ?? false;
    const inOrder = [...leading].sort(
      (a, b) =>
        Number(b.index === settings.pageStart) - Number(a.index === settings.pageStart) ||
        Number(isMajor(b)) - Number(isMajor(a)) ||
        a.order - b.order ||
        a.centerMm - b.centerMm,
    );
    for (const candidate of inOrder) {
      tryPlace(candidate);
      if (candidate.sharesPlaceWith) tryPlace(candidate.sharesPlaceWith);
    }
  }

  return placed
    .sort((a, b) => a.centerMm - b.centerMm)
    .map(({ index, centerMm }) => ({ index, centerMm }));
}
