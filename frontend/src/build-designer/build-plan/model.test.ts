import { describe, expect, it } from "vitest";

import { createDDObject, getDominoRowCol } from "../object-types/registry";
import {
  fieldDominoSize,
  gridBaseLocal,
  pitchX,
  pitchY,
  type FieldElementDDObject,
} from "../object-types/fieldElement/object-model";
import { generateDominoes } from "../dominoes/object-model";
import { dominoFootprintHalfExtents } from "../dominoes/footprint";
import { useDominoDataStore } from "../dominoes/store";
import { footprintBounds } from "../../utils/orientedRect";
import { buildPlanModel } from "./model";
import { layoutPlanDefinition } from "./layout/object-model";
import { paginateLayout } from "./layout/paginate";
import { sortPlanDefinition } from "./sort/object-model";
import { encodeSortRows } from "./sort/encode";
import {
  circleLayoutSettings,
  normalizeCircleField,
  type CircleFieldDDObject,
} from "../object-types/circleField/object-model";
import { layoutCircleField } from "../object-types/circleField/layout";
import { placeCircleFieldDominoes } from "../object-types/circleField/modeller";
import { heckWallLayout, type HeckWallDDObject } from "../object-types/heckWall/object-model";
import { placeHeckWallDominoes } from "../object-types/heckWall/modeller";
import type { FallWallDDObject } from "../object-types/fallWall/object-model";
import { placeFallWallDominoes } from "../object-types/fallWall/modeller";
import { getFormFactorSize } from "../../form-factors/registry";
import { inchesAndFraction } from "../../utils/units";
import { mm } from "./html";
import { axisNumberLengthMm, dominoBatch, EDGE_BLEED_MM, HEADER_HEIGHT_MM } from "./layout/paginate";
import { pageAxisLabels } from "./layout/emitHtml";
import { encodeLayoutCsv } from "./csv/encode";

// A plan reads where each domino is and which way it faces straight out of the
// domino data. These tests lay a small field's dominoes out the way its modeller
// does, put them in the store, and read the plan back.

/** A field of `rows` rows of `dominoesPerRow`, with its anchor at its first domino. */
function smallField(rows: number, dominoesPerRow: number): FieldElementDDObject {
  return {
    ...(createDDObject("fieldElement", "DDO-2") as FieldElementDDObject),
    rows,
    dominoesPerRow,
    originRow: 0,
    originDomino: 0,
  };
}

/** Puts the field's dominoes in the store where its modeller would, all unturned. */
function layOutDominoes(field: FieldElementDDObject) {
  const count = field.rows * field.dominoesPerRow;
  const data = generateDominoes(count);
  const size = fieldDominoSize(field);
  const base = gridBaseLocal(field);
  const rowColOf = getDominoRowCol(field)!;
  // Each domino goes at the grid's first center plus whole pitches, the same
  // sum the field's modeller uses.
  for (let i = 0; i < count; i++) {
    const { row, col } = rowColOf(i);
    data.positions[3 * i] = base.x + col * pitchX(size, field.dominoSpacing);
    data.positions[3 * i + 1] = base.y + row * pitchY(size, field.rowSpacing);
  }
  useDominoDataStore.getState().put(field.id, data);
  return data;
}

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
    const html = layoutPlanDefinition.render(model, layoutPlanDefinition.defaultOptions);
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

    const html = layoutPlanDefinition.render(model, layoutPlanDefinition.defaultOptions);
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

/** A circle field laid out in the domino store, as its modeller would. */
function storedCircleField(changes: Partial<CircleFieldDDObject>): CircleFieldDDObject {
  const circleField = normalizeCircleField({
    ...(createDDObject("circleField", "DDO-3") as CircleFieldDDObject),
    center: { x: 1000, y: 1000 },
    ...changes,
  });
  useDominoDataStore.getState().put(circleField.id, placeCircleFieldDominoes(circleField));
  return circleField;
}

describe("a circle field's sort plan", () => {
  it("lists the circles innermost first, each cut into quarters from the bottom domino", () => {
    // Circles of 8, 12, 16 and 20.
    const circleField = storedCircleField({ triggerMethod: "lever", circleCount: 4, dominoesAddedPerCircle: 4 });
    const model = buildPlanModel(circleField, [])!;
    expect(model.rowName).toBe("Circle");
    const rows = encodeSortRows(model, { ...sortPlanDefinition.defaultOptions, batching: true });
    // Every domino is unassigned, so each batch is one run as long as its quarter.
    expect(rows.map((row) => row.batches.map((batch) => batch[0].count))).toEqual([
      [2, 2, 2, 2],
      [3, 3, 3, 3],
      [4, 4, 4, 4],
      [5, 5, 5, 5],
    ]);
  });

  it("starts each quarter on the domino on that axis", () => {
    const circleField = storedCircleField({ triggerMethod: "lever", circleCount: 4, dominoesAddedPerCircle: 4 });
    const model = buildPlanModel(circleField, [])!;
    // Down the page, with the field's center where the guide lines cross.
    const [horizontalGuide] = model.nonGrid!.guideLines;
    const centerX = horizontalGuide.x1 + (horizontalGuide.x2 - horizontalGuide.x1) / 2;
    const centerY = horizontalGuide.y1;
    // Check every circle's four batch starts: bottom, right, top, left.
    for (let row = 0; row < model.rows; row++) {
      const starts = model.nonGrid!.batchStartsByRow[row];
      const pivotAt = (col: number) => model.dominoes.find((domino) => domino.row === row && domino.col === col)!;
      const [bottom, right, top, left] = starts.map(pivotAt);
      // The page's y runs down, so the bottom domino is below the center. The
      // positions are stored as 32-bit floats, good to a few thousandths of a
      // millimetre here, so that is how closely they are compared.
      expect(bottom.pivotX).toBeCloseTo(centerX, 3);
      expect(bottom.pivotY).toBeGreaterThan(centerY);
      expect(right.pivotY).toBeCloseTo(centerY, 3);
      expect(right.pivotX).toBeGreaterThan(centerX);
      expect(top.pivotX).toBeCloseTo(centerX, 3);
      expect(top.pivotY).toBeLessThan(centerY);
      expect(left.pivotY).toBeCloseTo(centerY, 3);
      expect(left.pivotX).toBeLessThan(centerX);
    }
  });

  it("keeps the domino trigger's seven as one batch, and gives a circle of 14 quarters of 4 and 3", () => {
    // The seven, then circles of 8 and 14.
    const circleField = storedCircleField({ triggerMethod: "dominoTrigger", circleCount: 2, dominoesAddedPerCircle: 6 });
    const model = buildPlanModel(circleField, [])!;
    const rows = encodeSortRows(model, { ...sortPlanDefinition.defaultOptions, batching: true });
    expect(rows.map((row) => row.batches.map((batch) => batch[0].count))).toEqual([
      [7],
      [2, 2, 2, 2],
      [4, 3, 4, 3],
    ]);
    const html = sortPlanDefinition.render(model, sortPlanDefinition.defaultOptions);
    expect(html).toContain("Circle 1:");
    expect(html).toContain("one per quarter circle");
  });
});

describe("a circle field's layout", () => {
  it("prints whole on one page, with its guide lines and no grid rules", () => {
    const circleField = storedCircleField({ triggerMethod: "lever", circleCount: 12 });
    const model = buildPlanModel(circleField, [])!;
    // Twelve circles are too many to read on one page, so Automatic would split them.
    const onePage = { ...layoutPlanDefinition.defaultOptions, layoutPages: "One page" as const };
    const plan = paginateLayout(model, onePage);
    expect(plan.pages).toHaveLength(1);
    expect(plan.pages[0].label).toBe(`Circles 1-${model.rows}`);
    // The whole drawing fits the page.
    const { capacity } = plan;
    expect(model.widthMm * capacity.scale).toBeLessThanOrEqual(plan.geometry.printableWidthMm);
    expect(model.heightMm * capacity.scale).toBeLessThanOrEqual(plan.geometry.printableHeightMm);

    const html = layoutPlanDefinition.render(model, onePage);
    // The two guide lines, drawn at their own thickness, and no other lines.
    expect(html.match(/<line /g)).toHaveLength(2);
  });

  it("lists every circle's distance from the center, in fours, in the units asked for", () => {
    // The trigger's seven, then circles of 8, 12, … 36: eight circles.
    const circleField = storedCircleField({ triggerMethod: "dominoTrigger", circleCount: 8 });
    const model = buildPlanModel(circleField, [])!;
    const radii = layoutCircleField(circleLayoutSettings(circleField))
      .circles.flatMap((circle) => (circle.radius === undefined ? [] : [circle.radius]));
    expect(model.markings!.distancesMm).toEqual(radii);

    // Metric: centimeters to the millimeter, with || after the fourth circle.
    const metric = layoutPlanDefinition.render(model, {
      ...layoutPlanDefinition.defaultOptions,
      markingUnits: "Metric",
    });
    const inCentimeters = radii.map((radius) => (radius / 10).toFixed(1));
    expect(metric).toContain("Circle dimensions (from inside out, in cm):");
    expect(metric).toContain(
      `${inCentimeters.slice(0, 4).join(" -- ")} &nbsp;||&nbsp; ${inCentimeters.slice(4).join(" -- ")}`,
    );

    // English: inches and a fraction.
    const english = layoutPlanDefinition.render(model, {
      ...layoutPlanDefinition.defaultOptions,
      markingUnits: "English",
    });
    expect(english).toContain("Circle dimensions (from inside out, in inches):");
    expect(english).toContain(radii.slice(0, 4).map(inchesAndFraction).join(" -- "));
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
    const everyFive = layoutPlanDefinition.render(model, {
      ...layoutPlanDefinition.defaultOptions,
      minorRows: 5,
      majorRows: 10,
      markingUnits: "Metric",
    });
    expect(everyFive).toContain("Row dimensions (from the top row down, in cm):");
    expect(everyFive).toContain(grouped([[0, 5], [5, 10], [10, 12]]));

    // A thin rule every 3 rows and a thick one every 10: before rows 4, 7, 10 and 11.
    const everyThree = layoutPlanDefinition.render(model, {
      ...layoutPlanDefinition.defaultOptions,
      minorRows: 3,
      majorRows: 10,
      markingUnits: "Metric",
    });
    expect(everyThree).toContain(grouped([[0, 3], [3, 6], [6, 9], [9, 10], [10, 12]]));
  });

  it("measures its columns as tiling edge to edge, each one domino's room wide", () => {
    const field = smallField(3, 4);
    layOutDominoes(field);
    const model = buildPlanModel(field, [])!;
    const { tracks } = paginateLayout(model, layoutPlanDefinition.defaultOptions);
    const size = fieldDominoSize(field);
    // No overhang, so a page's capacity is worked out exactly as it always was.
    expect(tracks.colAdvanceMm).toBeCloseTo(pitchX(size, field.dominoSpacing), 6);
    expect(tracks.colOverhangMm).toBeCloseTo(0, 6);
    expect(tracks.rowAdvanceMm).toBeCloseTo(pitchY(size, field.rowSpacing), 6);
    expect(tracks.rowOverhangMm).toBeCloseTo(0, 6);
    expect(tracks.dominoWidthMm).toBeCloseTo(tracks.colAdvanceMm, 6);
  });
});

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
    expect(model.staggeredColumns).toBe(true);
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
    const options = { ...layoutPlanDefinition.defaultOptions, paper: "Letter" as const };
    const plan = paginateLayout(model, options);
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
    const options = { ...layoutPlanDefinition.defaultOptions, minorRows: 5, majorRows: 10 };
    const plan = paginateLayout(model, options);
    const page = plan.pages.find((candidate) => candidate.rowStart < 5 && candidate.rowEnd > 5)!;
    // The thin rule between rows 5 and 6 (plan rows 4 and 5) runs along the
    // bottom of row 6, which is the top of row 5.
    const y = (plan.tracks.rowEndMm[5] - page.originYMm) * plan.capacity.scale;
    expect(plan.tracks.rowEndMm[5]).toBeCloseTo(plan.tracks.rowStartMm[4], 6);
    const html = layoutPlanDefinition.render(model, options);
    expect(html).toContain(`y1="${mm(y)}"`);
  });

  it("list no row dimensions", () => {
    const model = buildPlanModel(storedHeckWall(), [])!;
    expect(model.markings).toBeUndefined();
    const html = layoutPlanDefinition.render(model, layoutPlanDefinition.defaultOptions);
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
    expect(model.staggeredColumns).toBe(false);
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

  it("draw thick lines at the joins and no thin ones, and end pages only at joins", () => {
    const model = buildPlanModel(storedFallWall(3, 3), [])!;
    const options = { ...layoutPlanDefinition.defaultOptions, paper: "Letter" as const };
    const plan = paginateLayout(model, options);
    expect(plan.pages.length).toBeGreaterThan(1);
    for (const page of plan.pages) {
      expect(model.sections!.rowBoundaries).toContain(page.rowStart);
      expect(model.sections!.rowBoundaries).toContain(page.rowEnd);
      expect(model.sections!.colBoundaries).toContain(page.colStart);
      expect(model.sections!.colBoundaries).toContain(page.colEnd);
    }
    const html = layoutPlanDefinition.render(model, options);
    expect(html).not.toContain('stroke-width="0.45"');
  });

  it("fit as many whole walls on a page as it holds, though the walls are uneven", () => {
    const model = buildPlanModel(storedFallWall(3, 1), [])!;
    // 30 dominoes per page holds one wall at a time: 25, then 26, then 25.
    const manual = {
      ...layoutPlanDefinition.defaultOptions,
      pagination: "Paginate Manually" as const,
      colsPerPage: 30,
      rowsPerPage: 30,
    };
    const atJoins = paginateLayout(model, manual).pages.map((page) => [page.colStart, page.colEnd]);
    expect(atJoins).toEqual([[0, 25], [25, 51], [51, 76]]);
    // Breaking on Any cuts every 30 instead.
    const anywhere = paginateLayout(model, { ...manual, colBreak: "Any" as const });
    expect(anywhere.pages.map((page) => [page.colStart, page.colEnd])).toEqual([
      [0, 30],
      [30, 60],
      [60, 76],
    ]);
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

describe("row and column numbers on the Layout", () => {
  it("number each page's first row and column and every division, without crowding, and still fit", () => {
    const field = smallField(60, 200);
    layOutDominoes(field);
    const model = buildPlanModel(field, [])!;
    const options = { ...layoutPlanDefinition.defaultOptions, paper: "Letter" as const };
    const plan = paginateLayout(model, options);
    const { capacity, geometry, strips } = plan;
    expect(plan.pages.length).toBeGreaterThan(1);

    // Every page.
    for (const page of plan.pages) {
      const { alongTopBottom: columns, alongLeftRight: rows } = pageAxisLabels(plan, page);
      const columnIndices = columns.map((label) => label.index);
      expect(columnIndices).toContain(page.colStart);
      expect(rows.map((label) => label.index)).toContain(page.rowStart);
      // Every column division on the page, thick or thin.
      for (let col = page.colStart; col < page.colEnd; col++) {
        if (col % options.minorCols === 0) expect(columnIndices).toContain(col);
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
    const plan = paginateLayout(model, layoutPlanDefinition.defaultOptions);
    expect(plan.pages).toHaveLength(1);
    const { alongTopBottom: columns, alongLeftRight: rows } = pageAxisLabels(plan, plan.pages[0]);
    expect(columns.map((label) => label.index)).toEqual([...Array(12).keys()]);
    expect(rows.map((label) => label.index)).toEqual([0, 1, 2, 3]);
  });

  it("are left off, with no room kept for them, when the option is off", () => {
    const field = smallField(4, 12);
    layOutDominoes(field);
    const model = buildPlanModel(field, [])!;
    const options = { ...layoutPlanDefinition.defaultOptions, numberRowsAndColumns: false };
    const plan = paginateLayout(model, options);
    expect(plan.strips).toEqual({ leftRightMm: 0, topBottomMm: 0 });
    const labels = pageAxisLabels(plan, plan.pages[0]);
    expect([labels.alongTopBottom, labels.alongLeftRight]).toEqual([[], []]);
    expect(layoutPlanDefinition.render(model, options)).not.toContain('text-anchor="end"');
  });

  it("read 1, 2, 2, 3, 3 along a heck wall, each over its own dominoes", () => {
    const model = buildPlanModel(storedHeckWall(), [])!;
    const plan = paginateLayout(model, layoutPlanDefinition.defaultOptions);
    const page = plan.pages[0];
    const { alongTopBottom: columns } = pageAxisLabels(plan, page);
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

  it("number every join of a fall wall", () => {
    const model = buildPlanModel(storedFallWall(3, 3), [])!;
    const plan = paginateLayout(model, layoutPlanDefinition.defaultOptions);
    // Every page, and every join on it.
    for (const page of plan.pages) {
      const { alongTopBottom: columns, alongLeftRight: rows } = pageAxisLabels(plan, page);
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

  it("are not printed on a circle field's whole page", () => {
    const circleField = storedCircleField({ triggerMethod: "lever", circleCount: 4 });
    const model = buildPlanModel(circleField, [])!;
    const plan = paginateLayout(model, layoutPlanDefinition.defaultOptions);
    expect(plan.pages).toHaveLength(1);
    expect(plan.strips).toEqual({ leftRightMm: 0, topBottomMm: 0 });
  });
});

describe("a circle field's quarter pages", () => {
  const QUARTER_NAMES = [
    "Lower right quarter",
    "Upper right quarter",
    "Upper left quarter",
    "Lower left quarter",
  ];
  const quarterOptions = { ...layoutPlanDefinition.defaultOptions, layoutPages: "Pages by batch" as const };

  it("prints a page per quarter, each holding exactly its own quarter's dominoes", () => {
    const circleField = storedCircleField({ triggerMethod: "dominoTrigger", circleCount: 12 });
    const model = buildPlanModel(circleField, [])!;
    const plan = paginateLayout(model, quarterOptions);
    expect(plan.pages.map((page) => page.batch)).toEqual([0, 1, 2, 3]);
    // The trigger's seven are circle 1, and go with the first quarter only.
    expect(plan.pages.map((page) => page.label)).toEqual(
      QUARTER_NAMES.map((name, index) => `${name} — Circles ${index === 0 ? 1 : 2}-${model.rows}`),
    );

    // Every domino is on the page of its batch, inside that page's window.
    const { scale } = plan.capacity;
    for (const domino of model.dominoes) {
      const page = plan.pages[dominoBatch(model.nonGrid!, domino)];
      const pivotX = domino.pivotX;
      const pivotY = domino.pivotY;
      expect(pivotX).toBeGreaterThanOrEqual(page.originXMm - 1e-6);
      expect(pivotX).toBeLessThanOrEqual(page.originXMm + page.windowWidthMm + 1e-6);
      expect(pivotY).toBeGreaterThanOrEqual(page.originYMm - 1e-6);
      expect(pivotY).toBeLessThanOrEqual(page.originYMm + page.windowHeightMm + 1e-6);
    }

    // One scale for all four, and every window fits its paper at it.
    for (const page of plan.pages) {
      expect(plan.strips.leftRightMm + page.windowWidthMm * scale).toBeLessThanOrEqual(
        plan.geometry.printableWidthMm - 2 * EDGE_BLEED_MM + 1e-6,
      );
      expect(plan.strips.topBottomMm + page.windowHeightMm * scale).toBeLessThanOrEqual(
        plan.geometry.printableHeightMm - HEADER_HEIGHT_MM - 2 * EDGE_BLEED_MM + 1e-6,
      );
    }
    // A quarter is about half the field each way, so it prints larger than the whole would.
    const whole = paginateLayout(model, { ...quarterOptions, layoutPages: "One page" });
    expect(scale).toBeGreaterThan(whole.capacity.scale);
  });

  it("splits a large field automatically, and keeps a small one whole", () => {
    const large = buildPlanModel(storedCircleField({ triggerMethod: "lever", circleCount: 60 }), [])!;
    const largeWhole = paginateLayout(large, { ...quarterOptions, layoutPages: "One page" });
    expect(largeWhole.capacity.legibilityWarning).not.toBeNull();
    expect(paginateLayout(large, layoutPlanDefinition.defaultOptions).pages).toHaveLength(4);
    // One page forces it whole.
    expect(largeWhole.pages).toHaveLength(1);

    const small = buildPlanModel(storedCircleField({ triggerMethod: "lever", circleCount: 4 }), [])!;
    expect(paginateLayout(small, layoutPlanDefinition.defaultOptions).pages).toHaveLength(1);
  });

  it("numbers the circles along each quarter's two straight sides", () => {
    const circleField = storedCircleField({ triggerMethod: "lever", circleCount: 12 });
    const model = buildPlanModel(circleField, [])!;
    const plan = paginateLayout(model, quarterOptions);
    // The straight sides are the two axes: the lower right quarter's are its top
    // and left, and so on round.
    const expectedSides = [
      { leftRight: "left", topBottom: "top" },
      { leftRight: "left", topBottom: "bottom" },
      { leftRight: "right", topBottom: "bottom" },
      { leftRight: "right", topBottom: "top" },
    ];
    plan.pages.forEach((page, pageIndex) => {
      const labels = pageAxisLabels(plan, page);
      expect(labels.sides).toEqual(expectedSides[pageIndex]);
      // The innermost circle is always numbered, on both sides. The labels run
      // along the edge, which on some quarters ends at the innermost circle.
      expect(labels.alongTopBottom.map((label) => label.index)).toContain(0);
      expect(labels.alongLeftRight.map((label) => label.index)).toContain(0);
    });

    // Turned off, there are none and no room is kept for them.
    const unnumbered = paginateLayout(model, { ...quarterOptions, numberRowsAndColumns: false });
    expect(unnumbered.strips).toEqual({ leftRightMm: 0, topBottomMm: 0 });
  });

  it("draws the guide lines on every quarter, cut off at its edges", () => {
    const circleField = storedCircleField({ triggerMethod: "lever", circleCount: 12 });
    const model = buildPlanModel(circleField, [])!;
    const html = layoutPlanDefinition.render(model, { ...quarterOptions, numberRowsAndColumns: false });
    const pageSvgs = html.split("<svg ").slice(1);
    expect(pageSvgs).toHaveLength(4);
    for (const pageSvg of pageSvgs) {
      const [, outerWidth, outerHeight] = pageSvg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)!.map(Number);
      const lines = [...pageSvg.matchAll(/<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g)];
      expect(lines.length).toBeGreaterThan(0);
      // Every end lies within the drawing (the content is shifted in by the bleed).
      for (const line of lines) {
        const [x1, y1, x2, y2] = line.slice(1).map(Number);
        for (const x of [x1, x2]) {
          expect(x).toBeGreaterThanOrEqual(-1e-3);
          expect(x).toBeLessThanOrEqual(outerWidth);
        }
        for (const y of [y1, y2]) {
          expect(y).toBeGreaterThanOrEqual(-1e-3);
          expect(y).toBeLessThanOrEqual(outerHeight);
        }
      }
    }
  });
});
