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
import { inchesAndFraction } from "../../utils/units";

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
    const plan = paginateLayout(model, layoutPlanDefinition.defaultOptions);
    expect(plan.pages).toHaveLength(1);
    expect(plan.pages[0].label).toBe(`Circles 1-${model.rows}`);
    // The whole drawing fits the page.
    const { capacity } = plan;
    expect(model.widthMm * capacity.scale).toBeLessThanOrEqual(plan.geometry.printableWidthMm);
    expect(model.heightMm * capacity.scale).toBeLessThanOrEqual(plan.geometry.printableHeightMm);

    const html = layoutPlanDefinition.render(model, layoutPlanDefinition.defaultOptions);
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
});
