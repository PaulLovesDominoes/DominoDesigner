import type { PlanModel } from "../../model";

/**
 * Where each plan row and column sits, measured off the dominoes themselves
 * rather than assumed to be a regular grid.
 *
 * A field is regular, so every column comes out the same width — but taking the
 * measurements means a ragged element (some rows shorter than others), or one
 * whose rows are staggered like bricks, still paginates and draws correctly,
 * and nothing here has to know which it is looking at.
 */
export interface Tracks {
  /** Millimetres, model space. Indexed by plan column. */
  colStartMm: Float64Array;
  colEndMm: Float64Array;
  /**
   * Indexed by plan row. Rows run down the page as their numbers grow, except
   * for an element whose rows count up (PlanModel.rowsCountUp), where they run
   * up it.
   */
  rowStartMm: Float64Array;
  rowEndMm: Float64Array;
  /**
   * How far each column starts from the one before it (the largest such step),
   * and how much further than that one column reaches. A field's columns tile
   * edge to edge, so its overhang is nothing; a heck wall's staggered columns
   * each take in dominoes from two rows half a step apart, so they overlap by
   * the stagger. Either way, n columns side by side span at most
   * n × advance + overhang, which is what capacity is worked out from.
   */
  colAdvanceMm: number;
  colOverhangMm: number;
  /** The same for rows. */
  rowAdvanceMm: number;
  rowOverhangMm: number;
  /**
   * The largest room any one domino takes up on the page: what its number has
   * to fit in, and what the size limits apply to. The same as a column's width
   * and a row's height for a field, but narrower than a staggered column.
   */
  dominoWidthMm: number;
  dominoHeightMm: number;
}

/**
 * How far each track (a column, or a row) starts from the one before it, and how
 * much further than that the widest one reaches. See Tracks.colAdvanceMm.
 * Tracks holding no domino are skipped, having no start of their own. Steps are
 * measured either way, since an element's rows may run up the page.
 */
function advanceAndOverhang(
  startsMm: Float64Array,
  endsMm: Float64Array,
): { advanceMm: number; overhangMm: number } {
  let widestMm = 0;
  let advanceMm = 0;
  let previousStartMm: number | undefined;
  // Every track holding dominoes, in order.
  for (let index = 0; index < startsMm.length; index++) {
    if (!Number.isFinite(startsMm[index])) continue;
    widestMm = Math.max(widestMm, endsMm[index] - startsMm[index]);
    if (previousStartMm !== undefined) {
      advanceMm = Math.max(advanceMm, Math.abs(startsMm[index] - previousStartMm));
    }
    previousStartMm = startsMm[index];
  }
  // A single track, or tracks all starting in one place, step by their width.
  if (advanceMm <= 0) return { advanceMm: widestMm, overhangMm: 0 };
  return { advanceMm, overhangMm: Math.max(0, widestMm - advanceMm) };
}

export function measureTracks(model: PlanModel): Tracks {
  const colStartMm = new Float64Array(model.cols).fill(Infinity);
  const colEndMm = new Float64Array(model.cols).fill(-Infinity);
  const rowStartMm = new Float64Array(model.rows).fill(Infinity);
  const rowEndMm = new Float64Array(model.rows).fill(-Infinity);
  let dominoWidthMm = 0;
  let dominoHeightMm = 0;

  // Every domino widens its column and row to take it in.
  for (const domino of model.dominoes) {
    if (domino.x < colStartMm[domino.col]) colStartMm[domino.col] = domino.x;
    if (domino.x + domino.w > colEndMm[domino.col]) {
      colEndMm[domino.col] = domino.x + domino.w;
    }
    if (domino.y < rowStartMm[domino.row]) rowStartMm[domino.row] = domino.y;
    if (domino.y + domino.h > rowEndMm[domino.row]) {
      rowEndMm[domino.row] = domino.y + domino.h;
    }
    dominoWidthMm = Math.max(dominoWidthMm, domino.w);
    dominoHeightMm = Math.max(dominoHeightMm, domino.h);
  }

  // Measured before the empty tracks below are given a start, which they
  // don't really have.
  const columns = advanceAndOverhang(colStartMm, colEndMm);
  const rows = advanceAndOverhang(rowStartMm, rowEndMm);

  // A row or column with no dominoes in it at all would still be spanned by the
  // page it falls in, so give it zero width rather than leaving it infinite.
  for (let col = 0; col < model.cols; col++) {
    if (!Number.isFinite(colStartMm[col])) {
      colStartMm[col] = 0;
      colEndMm[col] = 0;
    }
  }
  for (let row = 0; row < model.rows; row++) {
    if (!Number.isFinite(rowStartMm[row])) {
      rowStartMm[row] = 0;
      rowEndMm[row] = 0;
    }
  }

  return {
    colStartMm,
    colEndMm,
    rowStartMm,
    rowEndMm,
    colAdvanceMm: columns.advanceMm,
    colOverhangMm: columns.overhangMm,
    rowAdvanceMm: rows.advanceMm,
    rowOverhangMm: rows.overhangMm,
    dominoWidthMm,
    dominoHeightMm,
  };
}
