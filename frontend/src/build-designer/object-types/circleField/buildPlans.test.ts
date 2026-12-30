import { describe, expect, it } from "vitest";

import { createDDObject } from "../registry";
import { useDominoDataStore } from "../../dominoes/store";
import { buildPlanModel } from "../../build-plan/model";
import { layoutPlanDefinition } from "../../build-plan/layout/object-model";
import { EDGE_BLEED_MM, HEADER_HEIGHT_MM } from "../../build-plan/layout/toolkit/printSizes";
import { encodeSortRows } from "../../build-plan/sort/encode";
import { sortPlanDefinition } from "../../build-plan/sort/object-model";
import { LAYOUT_DEFAULTS, layoutOptions } from "../../build-plan/testElements";
import { inchesAndFraction } from "../../../utils/units";
import { layoutCircleField } from "./layout";
import { placeCircleFieldDominoes } from "./modeller";
import { circleLayoutSettings, normalizeCircleField, type CircleFieldDDObject } from "./object-model";
import {
  circlePageNumbers,
  DEFAULT_CIRCLE_FIELD_LAYOUT_SETTINGS,
  dominoQuarter,
  paginateCircleField,
} from "./printLayoutPages";

// A circle field's printed plans: its Sort Plan's quarter batches, and its
// own Layout, whole or in quarters.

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
    /** A circle's four batch starts: bottom, right, top, left. */
    const quarterStarts = (row: number) => {
      const starts = model.nonGrid!.batchStartsByRow[row];
      return starts.map((col) => model.dominoes.find((domino) => domino.row === row && domino.col === col)!);
    };
    // Down the page, with the field's center midway between the innermost
    // circle's opposite starts.
    const [innerBottom, innerRight, innerTop, innerLeft] = quarterStarts(0);
    const centerX = (innerLeft.pivotX + innerRight.pivotX) / 2;
    const centerY = (innerTop.pivotY + innerBottom.pivotY) / 2;
    // Every circle.
    for (let row = 0; row < model.rows; row++) {
      const [bottom, right, top, left] = quarterStarts(row);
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
    const onePage = { pages: "One page" } as const;
    const plan = paginateCircleField(model, LAYOUT_DEFAULTS, onePage);
    expect(plan.pages).toHaveLength(1);
    expect(plan.pages[0].label).toBe(`Circles 1-${model.rows}`);
    // The whole drawing fits the page.
    const { capacity } = plan;
    expect(model.widthMm * capacity.scale).toBeLessThanOrEqual(plan.geometry.printableWidthMm);
    expect(model.heightMm * capacity.scale).toBeLessThanOrEqual(plan.geometry.printableHeightMm);

    const html = layoutPlanDefinition.render(model, layoutOptions(model, onePage));
    // The two guide lines, drawn at their own thickness, and no other lines.
    expect(html.match(/<line /g)).toHaveLength(2);
  });

  it("prints no row and column numbers on its whole page", () => {
    const circleField = storedCircleField({ triggerMethod: "lever", circleCount: 4 });
    const model = buildPlanModel(circleField, [])!;
    const plan = paginateCircleField(model, LAYOUT_DEFAULTS, DEFAULT_CIRCLE_FIELD_LAYOUT_SETTINGS);
    expect(plan.pages).toHaveLength(1);
    expect(plan.strips).toEqual({ leftRightMm: 0, topBottomMm: 0 });
  });

  it("lists every circle's distance from the center, in fours, in the units asked for", () => {
    // The trigger's seven, then circles of 8, 12, … 36: eight circles.
    const circleField = storedCircleField({ triggerMethod: "dominoTrigger", circleCount: 8 });
    const model = buildPlanModel(circleField, [])!;
    const radii = layoutCircleField(circleLayoutSettings(circleField))
      .circles.flatMap((circle) => (circle.radius === undefined ? [] : [circle.radius]));
    expect(model.markings!.distancesMm).toEqual(radii);

    // Metric: centimeters to the millimeter, with || after the fourth circle.
    const metric = layoutPlanDefinition.render(model, { ...LAYOUT_DEFAULTS, markingUnits: "Metric" });
    const inCentimeters = radii.map((radius) => (radius / 10).toFixed(1));
    expect(metric).toContain("Circle dimensions (from inside out, in cm):");
    expect(metric).toContain(
      `${inCentimeters.slice(0, 4).join(" -- ")} &nbsp;||&nbsp; ${inCentimeters.slice(4).join(" -- ")}`,
    );

    // English: inches and a fraction.
    const english = layoutPlanDefinition.render(model, { ...LAYOUT_DEFAULTS, markingUnits: "English" });
    expect(english).toContain("Circle dimensions (from inside out, in inches):");
    expect(english).toContain(radii.slice(0, 4).map(inchesAndFraction).join(" -- "));
  });
});

describe("a circle field's quarter pages", () => {
  const QUARTER_NAMES = [
    "Lower right quarter",
    "Upper right quarter",
    "Upper left quarter",
    "Lower left quarter",
  ];
  const quarters = { pages: "Four quarter pages" } as const;
  const onePage = { pages: "One page" } as const;

  it("prints a page per quarter, each holding exactly its own quarter's dominoes", () => {
    const circleField = storedCircleField({ triggerMethod: "dominoTrigger", circleCount: 12 });
    const model = buildPlanModel(circleField, [])!;
    const plan = paginateCircleField(model, LAYOUT_DEFAULTS, quarters);
    expect(plan.pages.map((page) => page.batch)).toEqual([0, 1, 2, 3]);
    // The trigger's seven are circle 1, and go with the first quarter only.
    expect(plan.pages.map((page) => page.label)).toEqual(
      QUARTER_NAMES.map((name, index) => `${name} — Circles ${index === 0 ? 1 : 2}-${model.rows}`),
    );

    // Every domino is on the page of its batch, inside that page's window.
    const { scale } = plan.capacity;
    for (const domino of model.dominoes) {
      const page = plan.pages[dominoQuarter(model, domino)];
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
    const whole = paginateCircleField(model, LAYOUT_DEFAULTS, onePage);
    expect(scale).toBeGreaterThan(whole.capacity.scale);
  });

  it("splits a large field automatically, and keeps a small one whole", () => {
    const automatic = DEFAULT_CIRCLE_FIELD_LAYOUT_SETTINGS;
    const large = buildPlanModel(storedCircleField({ triggerMethod: "lever", circleCount: 60 }), [])!;
    const largeWhole = paginateCircleField(large, LAYOUT_DEFAULTS, onePage);
    expect(largeWhole.capacity.legibilityWarning).not.toBeNull();
    expect(paginateCircleField(large, LAYOUT_DEFAULTS, automatic).pages).toHaveLength(4);
    // One page forces it whole.
    expect(largeWhole.pages).toHaveLength(1);

    const small = buildPlanModel(storedCircleField({ triggerMethod: "lever", circleCount: 4 }), [])!;
    expect(paginateCircleField(small, LAYOUT_DEFAULTS, automatic).pages).toHaveLength(1);
  });

  it("numbers the circles along each quarter's two straight sides", () => {
    const circleField = storedCircleField({ triggerMethod: "lever", circleCount: 12 });
    const model = buildPlanModel(circleField, [])!;
    const plan = paginateCircleField(model, LAYOUT_DEFAULTS, quarters);
    // The straight sides are the two axes: the lower right quarter's are its top
    // and left, and so on round.
    const expectedSides = [
      { leftRight: "left", topBottom: "top" },
      { leftRight: "left", topBottom: "bottom" },
      { leftRight: "right", topBottom: "bottom" },
      { leftRight: "right", topBottom: "top" },
    ];
    plan.pages.forEach((page, pageIndex) => {
      const labels = circlePageNumbers(model, plan, page);
      expect(labels.sides).toEqual(expectedSides[pageIndex]);
      // The innermost circle is always numbered, on both sides. The labels run
      // along the edge, which on some quarters ends at the innermost circle.
      expect(labels.alongTopBottom.map((label) => label.index)).toContain(0);
      expect(labels.alongLeftRight.map((label) => label.index)).toContain(0);
    });

    // Turned off, there are none and no room is kept for them.
    const unnumbered = paginateCircleField(model, { ...LAYOUT_DEFAULTS, numberRowsAndColumns: false }, quarters);
    expect(unnumbered.strips).toEqual({ leftRightMm: 0, topBottomMm: 0 });
  });

  it("draws the guide lines on every quarter, cut off at its edges", () => {
    const circleField = storedCircleField({ triggerMethod: "lever", circleCount: 12 });
    const model = buildPlanModel(circleField, [])!;
    const html = layoutPlanDefinition.render(model, layoutOptions(model, quarters, { numberRowsAndColumns: false }));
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
