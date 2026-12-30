import { describe, expect, it } from "vitest";

import { fieldDominoSize, pitchX, pitchY } from "../object-types/fieldElement/object-model";
import { dominoFootprintHalfExtents } from "../dominoes/footprint";
import { footprintBounds } from "../../utils/orientedRect";
import { buildPlanModel } from "./model";
import { layoutPlanDefinition } from "./layout/object-model";
import { DEFAULT_GRID_LAYOUT_SETTINGS, gridPageNumbers, paginateGrid } from "./layout/grid/paginateGrid";
import { sortPlanDefinition } from "./sort/object-model";
import { encodeSortRows } from "./sort/encode";
import { LAYOUT_DEFAULTS, layOutDominoes, layoutOptions, smallField } from "./testElements";
import { axisNumberLengthMm, EDGE_BLEED_MM, HEADER_HEIGHT_MM } from "./layout/toolkit/printSizes";

// A plan reads where each domino is and which way it faces straight out of the
// domino data. These tests lay a small field's dominoes out the way its modeller
// does, put them in the store, and read the plan back. Each other element
// type's plans are tested in that type's own folder (buildPlans.test.ts).

describe("a plan of dominoes square to the page", () => {
  it("is the field's grid, each cell exactly the room its domino owns", () => {
    const field = smallField(2, 3);
    layOutDominoes(field);
    const half = dominoFootprintHalfExtents(field);
    const size = fieldDominoSize(field);
    const columnPitch = pitchX(size, field.dominoSpacing);
    const rowPitch = pitchY(size, field.rowSpacing);

    const model = buildPlanModel(field, [])!;
    // A field gives each domino half its spacing on every side, so the cells
    // tile the element with nothing between them.
    expect(model.widthMm).toBeCloseTo(3 * columnPitch, 6);
    expect(model.heightMm).toBeCloseTo(2 * rowPitch, 6);

    // Go through every domino in the plan and check its cell and its turn.
    for (const domino of model.dominoes) {
      expect(domino.x).toBeCloseTo(domino.col * columnPitch, 6);
      expect(domino.y).toBeCloseTo(domino.row * rowPitch, 6);
      expect(domino.w).toBeCloseTo(half.left + half.right, 6);
      expect(domino.h).toBeCloseTo(half.down + half.up, 6);
      expect(domino.directionX).toBe(1);
      expect(domino.directionY === 0).toBe(true);
      // It stands where its cell says it does.
      expect(domino.pivotX).toBeCloseTo(domino.x + half.left, 6);
      expect(domino.pivotY).toBeCloseTo(domino.y + half.up, 6);
    }
  });

  it("prints with no domino turned", () => {
    const field = smallField(2, 3);
    layOutDominoes(field);
    const model = buildPlanModel(field, [])!;
    const html = layoutPlanDefinition.render(model, LAYOUT_DEFAULTS);
    expect(html).not.toContain("rotate(");
  });
});

describe("a plan with a turned domino", () => {
  it("measures the element round the turned footprint, and prints it turned", () => {
    const field = smallField(1, 2);
    const data = layOutDominoes(field);
    // Turn the second domino a quarter-turn, to face up the build plane.
    data.directions[2] = 0;
    data.directions[3] = 1;
    const half = dominoFootprintHalfExtents(field);

    // What the element should measure: the union of both footprints as they
    // actually face.
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 2; i++) {
      const bounds = footprintBounds(
        data.positions[3 * i],
        data.positions[3 * i + 1],
        data.directions[2 * i],
        data.directions[2 * i + 1],
        half,
      );
      minX = Math.min(minX, bounds.minX);
      maxX = Math.max(maxX, bounds.maxX);
      minY = Math.min(minY, bounds.minY);
      maxY = Math.max(maxY, bounds.maxY);
    }

    const model = buildPlanModel(field, [])!;
    expect(model.widthMm).toBeCloseTo(maxX - minX, 6);
    expect(model.heightMm).toBeCloseTo(maxY - minY, 6);

    // Facing up the build plane is facing up the page, which is towards
    // smaller page y.
    const turned = model.dominoes.find((domino) => domino.col === 1)!;
    expect(turned.directionX).toBe(0);
    expect(turned.directionY).toBe(-1);

    const html = layoutPlanDefinition.render(model, LAYOUT_DEFAULTS);
    expect(html.match(/rotate\(/g)).toHaveLength(1);
    expect(html).toContain("rotate(-90 ");
  });
});

describe("a field's sort plan", () => {
  it("still cuts each row into batches of the template size", () => {
    const field = smallField(1, 45);
    layOutDominoes(field);
    const model = buildPlanModel(field, [])!;
    expect(model.nonGrid).toBeUndefined();
    const [row] = encodeSortRows(model, { ...sortPlanDefinition.defaultOptions, batching: true, batchSize: 20 });
    // Every domino is unassigned, so each batch is one run of its whole length.
    expect(row.batches.map((batch) => batch[0].count)).toEqual([20, 20, 5]);
  });
});

describe("a field's layout", () => {
  it("lists every row's distance from the top row, grouped where the row rules fall", () => {
    const field = smallField(12, 3);
    layOutDominoes(field);
    const model = buildPlanModel(field, [])!;
    const rowPitch = pitchY(fieldDominoSize(field), field.rowSpacing);
    // The top row, then one more pitch for each row below it.
    const distances = Array.from({ length: 12 }, (_, rowFromTop) => rowFromTop * rowPitch);
    expect(model.markings!.distancesMm).toEqual(distances);
    const inCentimeters = distances.map((distance) => (distance / 10).toFixed(1));

    /** The distances written out in groups, each group a [first, past-last] range of rows. */
    const grouped = (ranges: Array<[number, number]>) =>
      ranges
        .map(([first, pastLast]) => inCentimeters.slice(first, pastLast).join(" -- "))
        .join(" &nbsp;||&nbsp; ");

    // A thin rule every 5 rows and a thick one every 10: a || before rows 6 and 11.
    const everyFive = layoutPlanDefinition.render(
      model,
      layoutOptions(model, { minorRows: 5, majorRows: 10 }, { markingUnits: "Metric" }),
    );
    expect(everyFive).toContain("Row dimensions (from the top row down, in cm):");
    expect(everyFive).toContain(grouped([[0, 5], [5, 10], [10, 12]]));

    // A thin rule every 3 rows and a thick one every 10: before rows 4, 7, 10 and 11.
    const everyThree = layoutPlanDefinition.render(
      model,
      layoutOptions(model, { minorRows: 3, majorRows: 10 }, { markingUnits: "Metric" }),
    );
    expect(everyThree).toContain(grouped([[0, 3], [3, 6], [6, 9], [9, 10], [10, 12]]));
  });

  it("measures its columns as tiling edge to edge, each one domino's room wide", () => {
    const field = smallField(3, 4);
    layOutDominoes(field);
    const model = buildPlanModel(field, [])!;
    const { tracks } = paginateGrid(model, LAYOUT_DEFAULTS, DEFAULT_GRID_LAYOUT_SETTINGS, "settings");
    const size = fieldDominoSize(field);
    // No overhang, so a page's capacity is worked out exactly as it always was.
    expect(tracks.colAdvanceMm).toBeCloseTo(pitchX(size, field.dominoSpacing), 6);
    expect(tracks.colOverhangMm).toBeCloseTo(0, 6);
    expect(tracks.rowAdvanceMm).toBeCloseTo(pitchY(size, field.rowSpacing), 6);
    expect(tracks.rowOverhangMm).toBeCloseTo(0, 6);
    expect(tracks.dominoWidthMm).toBeCloseTo(tracks.colAdvanceMm, 6);
  });
});

describe("row and column numbers on a field's layout", () => {
  it("number each page's first row and column and every division, without crowding, and still fit", () => {
    const field = smallField(60, 200);
    layOutDominoes(field);
    const model = buildPlanModel(field, [])!;
    const options = { ...LAYOUT_DEFAULTS, paper: "Letter" as const };
    const settings = DEFAULT_GRID_LAYOUT_SETTINGS;
    const plan = paginateGrid(model, options, settings, "settings");
    const { capacity, geometry, strips } = plan;
    expect(plan.pages.length).toBeGreaterThan(1);

    // Every page.
    for (const page of plan.pages) {
      const { alongTopBottom: columns, alongLeftRight: rows } = gridPageNumbers(
        model,
        settings,
        "settings",
        plan,
        page,
      );
      const columnIndices = columns.map((label) => label.index);
      expect(columnIndices).toContain(page.colStart);
      expect(rows.map((label) => label.index)).toContain(page.rowStart);
      // Every column division on the page, thick or thin.
      for (let col = page.colStart; col < page.colEnd; col++) {
        if (col % settings.minorCols === 0) expect(columnIndices).toContain(col);
      }
      // No two column numbers touch.
      for (let i = 1; i < columns.length; i++) {
        const halves =
          (axisNumberLengthMm(columns[i - 1].index + 1) + axisNumberLengthMm(columns[i].index + 1)) / 2;
        expect(columns[i].centerMm - columns[i - 1].centerMm).toBeGreaterThan(halves);
      }
      // The grid and its strips fit the paper.
      expect(strips.leftRightMm + page.windowWidthMm * capacity.scale).toBeLessThanOrEqual(
        geometry.printableWidthMm - 2 * EDGE_BLEED_MM + 1e-6,
      );
      expect(strips.topBottomMm + page.windowHeightMm * capacity.scale).toBeLessThanOrEqual(
        geometry.printableHeightMm - HEADER_HEIGHT_MM - 2 * EDGE_BLEED_MM + 1e-6,
      );
    }
  });

  it("number every column of a wide-celled page", () => {
    const field = smallField(4, 12);
    layOutDominoes(field);
    const model = buildPlanModel(field, [])!;
    const settings = DEFAULT_GRID_LAYOUT_SETTINGS;
    const plan = paginateGrid(model, LAYOUT_DEFAULTS, settings, "settings");
    expect(plan.pages).toHaveLength(1);
    const { alongTopBottom: columns, alongLeftRight: rows } = gridPageNumbers(
      model,
      settings,
      "settings",
      plan,
      plan.pages[0],
    );
    expect(columns.map((label) => label.index)).toEqual([...Array(12).keys()]);
    expect(rows.map((label) => label.index)).toEqual([0, 1, 2, 3]);
  });

  it("are left off, with no room kept for them, when the option is off", () => {
    const field = smallField(4, 12);
    layOutDominoes(field);
    const model = buildPlanModel(field, [])!;
    const options = { ...LAYOUT_DEFAULTS, numberRowsAndColumns: false };
    const settings = DEFAULT_GRID_LAYOUT_SETTINGS;
    const plan = paginateGrid(model, options, settings, "settings");
    expect(plan.strips).toEqual({ leftRightMm: 0, topBottomMm: 0 });
    const labels = gridPageNumbers(model, settings, "settings", plan, plan.pages[0]);
    expect([labels.alongTopBottom, labels.alongLeftRight]).toEqual([[], []]);
    expect(layoutPlanDefinition.render(model, options)).not.toContain('text-anchor="end"');
  });
});
