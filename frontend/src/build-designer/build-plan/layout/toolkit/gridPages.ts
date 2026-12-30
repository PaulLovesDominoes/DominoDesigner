import type { PlanDomino, PlanModel } from "../../model";
import type { PageGeometry } from "../../paper";
import type { AxisStrips, SheetCell } from "../sheet";
import type { LayoutCapacity } from "./capacity";
import type { Tracks } from "./tracks";

/**
 * Cutting an element printed as rows and columns into pages, and drawing the
 * cells of one page.
 */

/** A layout of rows and columns worked out, before it is turned into sheets. */
export interface GridPagination {
  geometry: PageGeometry;
  capacity: LayoutCapacity;
  tracks: Tracks;
  /** The room kept on every page for its row and column numbers. */
  strips: AxisStrips;
  pages: GridPage[];
}

/** One page of rows and columns, and the part of the drawing it shows. */
export interface GridPage {
  pageRow: number;
  pageCol: number;
  /** Plan indices, `start` inclusive and `end` exclusive. */
  rowStart: number;
  rowEnd: number;
  colStart: number;
  colEnd: number;
  label: string;
  /** The model-space window this page shows, in millimetres before scaling. */
  originXMm: number;
  originYMm: number;
  windowWidthMm: number;
  windowHeightMm: number;
}

/**
 * Every page: each run of rows (from row 1, which is at the bottom of the
 * drawing when the rows count up), crossed with each run of columns.
 */
export function gridPages(
  tracks: Tracks,
  rowRuns: ReadonlyArray<[number, number]>,
  colRuns: ReadonlyArray<[number, number]>,
): GridPage[] {
  const pages: GridPage[] = [];
  rowRuns.forEach(([rowStart, rowEnd], pageRow) => {
    colRuns.forEach(([colStart, colEnd], pageCol) => {
      // The window takes in the whole of its first and last tracks. Measured
      // from both ends because rows that count up run up the page, so the
      // first row is then the lowest rather than the highest.
      const originXMm = Math.min(tracks.colStartMm[colStart], tracks.colStartMm[colEnd - 1]);
      const farXMm = Math.max(tracks.colEndMm[colStart], tracks.colEndMm[colEnd - 1]);
      const originYMm = Math.min(tracks.rowStartMm[rowStart], tracks.rowStartMm[rowEnd - 1]);
      const farYMm = Math.max(tracks.rowEndMm[rowStart], tracks.rowEndMm[rowEnd - 1]);
      pages.push({
        pageRow,
        pageCol,
        rowStart,
        rowEnd,
        colStart,
        colEnd,
        // Both counted from 1, matching what is printed inside the legend and
        // what a builder reads off the grid.
        label:
          `Page ${pageRow + 1}:${pageCol + 1} — ` +
          `Rows ${rowStart + 1}-${rowEnd}, Columns ${colStart + 1}-${colEnd}`,
        originXMm,
        originYMm,
        windowWidthMm: farXMm - originXMm,
        windowHeightMm: farYMm - originYMm,
      });
    });
  });
  return pages;
}

/**
 * Lays the dominoes out by plan row and column so each page can pick out its own
 * without walking all of them again. A missing entry is simply a position with
 * no domino, which draws as nothing.
 */
export function dominoesByRowCol(model: PlanModel): Array<PlanDomino | undefined> {
  const cells: Array<PlanDomino | undefined> = new Array(model.rows * model.cols);
  for (const domino of model.dominoes) {
    cells[domino.row * model.cols + domino.col] = domino;
  }
  return cells;
}

/** A domino's cell on a page whose window starts at (originXMm, originYMm), at `scale`. */
export function dominoCell(domino: PlanDomino, originXMm: number, originYMm: number, scale: number): SheetCell {
  return {
    x: (domino.x - originXMm) * scale,
    y: (domino.y - originYMm) * scale,
    w: domino.w * scale,
    h: domino.h * scale,
    directionX: domino.directionX,
    directionY: domino.directionY,
    pivotX: (domino.pivotX - originXMm) * scale,
    pivotY: (domino.pivotY - originYMm) * scale,
    colorIndex: domino.colorIndex,
  };
}

/** The cells of every domino in a grid page's rows and columns, row by row. */
export function gridPageCells(
  model: PlanModel,
  byRowCol: Array<PlanDomino | undefined>,
  page: GridPage,
  scale: number,
): SheetCell[] {
  const cells: SheetCell[] = [];
  // Every domino on the page, by row and column.
  for (let row = page.rowStart; row < page.rowEnd; row++) {
    for (let col = page.colStart; col < page.colEnd; col++) {
      const domino = byRowCol[row * model.cols + col];
      if (domino) cells.push(dominoCell(domino, page.originXMm, page.originYMm, scale));
    }
  }
  return cells;
}
