import { describe, expect, it } from "vitest";

import { createDDObject } from "../registry";
import { useDominoDataStore } from "../../dominoes/store";
import { buildPlanModel } from "../../build-plan/model";
import { encodeLayoutCsv } from "../../build-plan/csv/encode";
import { gridLayout } from "../../build-plan/layout/grid/gridLayout";
import {
  DEFAULT_GRID_AT_JOINS_SETTINGS,
  gridColRuleWidth,
  gridPageNumbers,
  gridRowRuleWidth,
  paginateGrid,
} from "../../build-plan/layout/grid/paginateGrid";
import { layoutPlanDefinition } from "../../build-plan/layout/object-model";
import { MAJOR_RULE_MM, MINOR_RULE_MM } from "../../build-plan/layout/toolkit/rules";
import { encodeSortRows } from "../../build-plan/sort/encode";
import { sortPlanDefinition } from "../../build-plan/sort/object-model";
import { LAYOUT_DEFAULTS, layoutOptions } from "../../build-plan/testElements";
import { placeFallWallDominoes } from "./modeller";
import type { FallWallDDObject } from "./object-model";

// A fall wall's printed plans: rows counted down to its floor row, and the
// grid Layout divided at the joins between its walls.

/**
 * A fall wall assembly of the default walls, `wallsWide` by `wallsHigh`, laid
 * out in the domino store as its modeller would. With pro dominoes, 3 wide by
 * 3 high is 76 dominoes per row and 73 rows.
 */
function storedFallWall(wallsWide: number, wallsHigh: number): FallWallDDObject {
  const wall = {
    ...(createDDObject("fallWall", "DDO-5") as FallWallDDObject),
    wallsWide,
    wallsHigh,
  };
  useDominoDataStore.getState().put(wall.id, placeFallWallDominoes(wall));
  return wall;
}

describe("a fall wall's plans", () => {
  it("count rows from the top, ending with the floor row, which is taller", () => {
    const wall = storedFallWall(3, 3);
    const model = buildPlanModel(wall, [])!;
    expect(model.rowsCountUp).toBe(false);
    expect(model.layout).toBe(gridLayout("joins"));
    expect(model.layout.defaultSettings).toBe(DEFAULT_GRID_AT_JOINS_SETTINGS);
    expect(model.rows).toBe(73);
    expect(model.cols).toBe(76);

    // Plan row 0 prints at the top, and the floor row (the last) on the
    // bottom edge. Nothing covers the floor row, so it is the tallest.
    const topRow = model.dominoes.filter((domino) => domino.row === 0);
    const floorRow = model.dominoes.filter((domino) => domino.row === model.rows - 1);
    for (const domino of topRow) expect(domino.y).toBeCloseTo(0, 3);
    for (const domino of floorRow) expect(domino.y + domino.h).toBeCloseTo(model.heightMm, 3);
    expect(floorRow[0].h).toBeGreaterThan(topRow[0].h);

    // The Sort Plan starts at the top row too.
    const [firstSortRow] = encodeSortRows(model, sortPlanDefinition.defaultOptions);
    expect(firstSortRow.number).toBe(1);
    expect(firstSortRow.slots).toBe(76);
  });

  it("start a section at each wall, with the bottom wall's taking the floor row", () => {
    const model = buildPlanModel(storedFallWall(3, 3), [])!;
    // The top two walls have 24 rows each, the bottom one 24 plus the floor
    // row. Across, the 76 dominoes are split 25, 26 and 25 by which wall each
    // one's center is over.
    expect(model.sections?.rowBoundaries).toEqual([0, 24, 48, 73]);
    expect(model.sections?.colBoundaries).toEqual([0, 25, 51, 76]);
  });

  it("draw thick lines at the joins and thin ones counted from each join", () => {
    const model = buildPlanModel(storedFallWall(3, 3), [])!;
    const settings = { ...DEFAULT_GRID_AT_JOINS_SETTINGS, minorRows: 10, minorCols: 10 };
    // Rows: joins at 0, 24, 48 and 73, so thin rules at 10 and 20 in each
    // wall, starting again after every join.
    const rowWidths = [0, 10, 20, 24, 34, 44, 48, 58, 68].map((row) =>
      gridRowRuleWidth(model, settings, "joins", row),
    );
    expect(rowWidths).toEqual([
      MAJOR_RULE_MM, MINOR_RULE_MM, MINOR_RULE_MM,
      MAJOR_RULE_MM, MINOR_RULE_MM, MINOR_RULE_MM,
      MAJOR_RULE_MM, MINOR_RULE_MM, MINOR_RULE_MM,
    ]);
    expect(gridRowRuleWidth(model, settings, "joins", 30)).toBe(0);
    // Columns: joins at 0, 25, 51 and 76, so thin rules at 35 and 45 in the middle wall.
    expect(gridColRuleWidth(model, settings, "joins", 35)).toBe(MINOR_RULE_MM);
    expect(gridColRuleWidth(model, settings, "joins", 45)).toBe(MINOR_RULE_MM);
    expect(gridColRuleWidth(model, settings, "joins", 30)).toBe(0);

    const html = layoutPlanDefinition.render(model, layoutOptions(model, settings));
    expect(html).toContain(`stroke-width="${MINOR_RULE_MM}"`);
  });

  it("end pages only at joins on Major, and at a join or a thin line on Major or minor", () => {
    const model = buildPlanModel(storedFallWall(3, 3), [])!;
    const options = { ...LAYOUT_DEFAULTS, paper: "Letter" as const };
    const atJoins = { ...DEFAULT_GRID_AT_JOINS_SETTINGS, rowBreak: "Major" as const, colBreak: "Major" as const };
    const plan = paginateGrid(model, options, atJoins, "joins");
    expect(plan.pages.length).toBeGreaterThan(1);
    for (const page of plan.pages) {
      expect(model.sections!.rowBoundaries).toContain(page.rowStart);
      expect(model.sections!.rowBoundaries).toContain(page.rowEnd);
      expect(model.sections!.colBoundaries).toContain(page.colStart);
      expect(model.sections!.colBoundaries).toContain(page.colEnd);
    }

    // 40 rows a page, with thin rules every 10 rows. On Major each wall is a
    // page of its own. On Major or minor the first page runs on to the second
    // wall's first thin rule (row 34), and the second takes the rest.
    const manual = {
      ...atJoins,
      pagination: "Paginate Manually" as const,
      rowsPerPage: 40,
      colsPerPage: 100,
      minorRows: 10,
    };
    /** Each page's rows, as "start-end", once per row of pages. */
    const rowRuns = (rowBreak: "Major" | "Major or minor") => [
      ...new Set(
        paginateGrid(model, options, { ...manual, rowBreak }, "joins").pages.map(
          (page) => `${page.rowStart}-${page.rowEnd}`,
        ),
      ),
    ];
    expect(rowRuns("Major")).toEqual(["0-24", "24-48", "48-73"]);
    expect(rowRuns("Major or minor")).toEqual(["0-34", "34-73"]);
  });

  it("fit as many whole walls on a page as it holds, though the walls are uneven", () => {
    const model = buildPlanModel(storedFallWall(3, 1), [])!;
    // 30 dominoes per page holds one wall at a time: 25, then 26, then 25.
    const manual = {
      ...DEFAULT_GRID_AT_JOINS_SETTINGS,
      pagination: "Paginate Manually" as const,
      colsPerPage: 30,
      rowsPerPage: 30,
    };
    const atJoins = paginateGrid(model, LAYOUT_DEFAULTS, manual, "joins").pages.map((page) => [
      page.colStart,
      page.colEnd,
    ]);
    expect(atJoins).toEqual([[0, 25], [25, 51], [51, 76]]);
    // Breaking on Any cuts every 30 instead.
    const anywhere = paginateGrid(model, LAYOUT_DEFAULTS, { ...manual, colBreak: "Any" as const }, "joins");
    expect(anywhere.pages.map((page) => [page.colStart, page.colEnd])).toEqual([
      [0, 30],
      [30, 60],
      [60, 76],
    ]);
  });

  it("number every join on the Layout", () => {
    const model = buildPlanModel(storedFallWall(3, 3), [])!;
    const settings = DEFAULT_GRID_AT_JOINS_SETTINGS;
    const plan = paginateGrid(model, LAYOUT_DEFAULTS, settings, "joins");
    // Every page, and every join on it.
    for (const page of plan.pages) {
      const { alongTopBottom: columns, alongLeftRight: rows } = gridPageNumbers(
        model,
        settings,
        "joins",
        plan,
        page,
      );
      for (const join of model.sections!.colBoundaries) {
        if (join >= page.colStart && join < page.colEnd) {
          expect(columns.map((label) => label.index)).toContain(join);
        }
      }
      for (const join of model.sections!.rowBoundaries) {
        if (join >= page.rowStart && join < page.rowEnd) {
          expect(rows.map((label) => label.index)).toContain(join);
        }
      }
    }
  });

  it("make each wall's part of a row one batch in the Sort Plan", () => {
    const model = buildPlanModel(storedFallWall(3, 1), [])!;
    const rows = encodeSortRows(model, sortPlanDefinition.defaultOptions);
    // Every row, top to floor: three batches, of the three walls' dominoes.
    for (const row of rows) {
      const batchLengths = row.batches.map((batch) =>
        batch.reduce((sum, run) => sum + run.count, 0),
      );
      expect(batchLengths).toEqual([25, 26, 25]);
    }
  });

  it("say in the CSV how the rows are numbered", () => {
    const model = buildPlanModel(storedFallWall(1, 1), [])!;
    const lines = encodeLayoutCsv(model).split("\r\n");
    expect(lines.some((line) => line.includes("Rows are counted from the top"))).toBe(true);
  });
});
