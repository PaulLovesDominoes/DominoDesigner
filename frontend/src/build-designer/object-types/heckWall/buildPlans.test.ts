import { describe, expect, it } from "vitest";

import { createDDObject } from "../registry";
import { useDominoDataStore } from "../../dominoes/store";
import { buildPlanModel } from "../../build-plan/model";
import { encodeLayoutCsv } from "../../build-plan/csv/encode";
import { mm } from "../../build-plan/html";
import { layoutPlanDefinition } from "../../build-plan/layout/object-model";
import { EDGE_BLEED_MM, HEADER_HEIGHT_MM } from "../../build-plan/layout/toolkit/printSizes";
import { encodeSortRows } from "../../build-plan/sort/encode";
import { sortPlanDefinition } from "../../build-plan/sort/object-model";
import { LAYOUT_DEFAULTS, layoutOptions } from "../../build-plan/testElements";
import { getFormFactorSize } from "../../../form-factors/registry";
import { placeHeckWallDominoes } from "./modeller";
import { heckWallLayout, type HeckWallDDObject } from "./object-model";
import {
  DEFAULT_HECK_WALL_LAYOUT_SETTINGS,
  heckWallPageNumbers,
  paginateHeckWall,
} from "./printLayoutPages";

// A heck wall's printed plans: rows counted up from the trigger board, cells
// face-on, and its own Layout of staggered rows.

/** A heck wall (the default one, unless changed), laid out in the domino store as its modeller would. */
function storedHeckWall(changes: Partial<HeckWallDDObject> = {}): HeckWallDDObject {
  const wall = { ...(createDDObject("heckWall", "DDO-4") as HeckWallDDObject), ...changes };
  useDominoDataStore.getState().put(wall.id, placeHeckWallDominoes(wall));
  return wall;
}

describe("a heck wall's plans", () => {
  it("count rows from the bottom, which still prints at the bottom of the page", () => {
    const wall = storedHeckWall();
    const layout = heckWallLayout(wall);
    const model = buildPlanModel(wall, [])!;
    expect(model.rowsCountUp).toBe(true);
    expect(model.layout.id).toBe("heckWall");
    expect(model.rows).toBe(layout.rowCount);

    // Every domino's plan row is its row up the wall, and the lower it is on
    // the wall, the lower it prints: row 0's dominoes sit on the drawing's
    // bottom edge.
    for (const domino of model.dominoes) {
      if (domino.row === 0) expect(domino.y + domino.h).toBeCloseTo(model.heightMm, 6);
    }
    const rowZero = model.dominoes.find((domino) => domino.row === 0)!;
    const rowOne = model.dominoes.find((domino) => domino.row === 1)!;
    expect(rowOne.y).toBeLessThan(rowZero.y);

    // The Sort Plan starts at the bottom row, which holds the odd rows' count.
    const [firstSortRow] = encodeSortRows(model, sortPlanDefinition.defaultOptions);
    expect(firstSortRow.number).toBe(1);
    expect(firstSortRow.slots).toBe(layout.dominoesPerOddRow);
  });

  it("print each domino face-on, as its length by its width", () => {
    const wall = storedHeckWall();
    const size = getFormFactorSize(wall.formFactor);
    const model = buildPlanModel(wall, [])!;
    // Every domino: lying flat, its length runs across the page and its width up it.
    for (const domino of model.dominoes) {
      expect(domino.w).toBeCloseTo(size.length, 6);
      expect(domino.h).toBeCloseTo(size.width, 6);
      expect(domino.directionX).toBe(1);
    }
  });

  it("lay out pages that fit the paper, with readable numbers and no column rules", () => {
    // A wall a few meters across and two up, so it needs several pages each way.
    const wall = storedHeckWall({ boardWidth: 4000, boardHeight: 2000 });
    const model = buildPlanModel(wall, [])!;
    const options = { ...LAYOUT_DEFAULTS, paper: "Letter" as const };
    const plan = paginateHeckWall(model, options, DEFAULT_HECK_WALL_LAYOUT_SETTINGS);
    const { capacity, geometry } = plan;
    expect(new Set(plan.pages.map((page) => page.pageCol)).size).toBeGreaterThan(1);
    expect(new Set(plan.pages.map((page) => page.pageRow)).size).toBeGreaterThan(1);
    expect(plan.pages[0].label).toContain("Rows 1-");

    // The number fits inside the domino as it is printed, both ways.
    expect(capacity.numberFontMm).toBeGreaterThanOrEqual(2.6 - 1e-9);
    expect(capacity.numberFontMm).toBeLessThanOrEqual(capacity.cellHeightMm);
    expect(capacity.legibilityWarning).toBeNull();

    // Every page's drawing fits the paper, stagger and all.
    for (const page of plan.pages) {
      expect(page.windowWidthMm * capacity.scale).toBeLessThanOrEqual(
        geometry.printableWidthMm - 2 * EDGE_BLEED_MM + 1e-6,
      );
      expect(page.windowHeightMm * capacity.scale).toBeLessThanOrEqual(
        geometry.printableHeightMm - HEADER_HEIGHT_MM - 2 * EDGE_BLEED_MM + 1e-6,
      );
    }

    // The only upright lines are each page's two side edges: a column rule
    // would cut through every other row.
    const html = layoutPlanDefinition.render(model, options);
    const uprightLines = html.match(/<line x1="([\d.-]+)" y1="0" x2="\1" /g) ?? [];
    expect(uprightLines).toHaveLength(2 * plan.pages.length);
  });

  it("draw each row rule along the bottom of the row it comes before", () => {
    const wall = storedHeckWall({ boardWidth: 4000, boardHeight: 2000 });
    const model = buildPlanModel(wall, [])!;
    const settings = { ...DEFAULT_HECK_WALL_LAYOUT_SETTINGS, minorRows: 5, majorRows: 10 };
    const plan = paginateHeckWall(model, LAYOUT_DEFAULTS, settings);
    const page = plan.pages.find((candidate) => candidate.rowStart < 5 && candidate.rowEnd > 5)!;
    // The thin rule between rows 5 and 6 (plan rows 4 and 5) runs along the
    // bottom of row 6, which is the top of row 5.
    const y = (plan.tracks.rowEndMm[5] - page.originYMm) * plan.capacity.scale;
    expect(plan.tracks.rowEndMm[5]).toBeCloseTo(plan.tracks.rowStartMm[4], 6);
    const html = layoutPlanDefinition.render(model, layoutOptions(model, settings));
    expect(html).toContain(`y1="${mm(y)}"`);
  });

  it("number its columns 1, 2, 2, 3, 3 on the Layout, each over its own dominoes", () => {
    const model = buildPlanModel(storedHeckWall(), [])!;
    const settings = DEFAULT_HECK_WALL_LAYOUT_SETTINGS;
    const plan = paginateHeckWall(model, LAYOUT_DEFAULTS, settings);
    const page = plan.pages[0];
    const { alongTopBottom: columns } = heckWallPageNumbers(model, settings, plan, page);
    expect(columns.slice(0, 5).map((label) => label.index + 1)).toEqual([1, 2, 2, 3, 3]);

    // Each number lies over a domino of its column on this page.
    const { scale } = plan.capacity;
    for (const label of columns) {
      const under = model.dominoes.some((domino) => {
        if (domino.col !== label.index) return false;
        if (domino.row < page.rowStart || domino.row >= page.rowEnd) return false;
        const startMm = (domino.x - page.originXMm) * scale;
        return label.centerMm >= startMm - 1e-6 && label.centerMm <= startMm + domino.w * scale + 1e-6;
      });
      expect(under).toBe(true);
    }
  });

  it("list no row dimensions", () => {
    const model = buildPlanModel(storedHeckWall(), [])!;
    expect(model.markings).toBeUndefined();
    const html = layoutPlanDefinition.render(model, LAYOUT_DEFAULTS);
    expect(html).not.toContain("Row dimensions");
  });

  it("write the CSV grid the right way up, ending with row 1, and say how it is numbered", () => {
    const wall = storedHeckWall();
    const model = buildPlanModel(wall, [])!;
    const lines = encodeLayoutCsv(model).split("\r\n");
    // After the column numbers, the top row of the wall, down to row 1.
    expect(lines[1].startsWith(`${model.rows},`)).toBe(true);
    expect(lines[model.rows].startsWith("1,")).toBe(true);
    expect(lines.some((line) => line.includes("Rows are counted from the bottom"))).toBe(true);
  });
});
