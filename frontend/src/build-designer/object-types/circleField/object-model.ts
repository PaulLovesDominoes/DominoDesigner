import { RiDiscLine } from "@remixicon/react";

import type { Bounds, Position } from "../../../types";
import {
  DEFAULT_FORM_FACTOR_ID,
  FORM_FACTOR_IDS,
  getFormFactorSize,
  type FormFactorId,
} from "../../../form-factors/registry";
import {
  readCount,
  readNumber,
  readNumberOneOf,
  readOneOf,
  readPosition,
} from "../../build-model/file/readPropertyFields";
import type { CreationDrag, DDObjectBase, DDObjectTypeDefinition } from "../base";
import CircleFieldEditor from "./editor";
import CircleFieldModeller from "./modeller";
import CircleFieldCreationPreview from "./creationPreview";
import {
  CIRCLE_GROWTH_CHOICES,
  CIRCLE_TRIGGER_METHODS,
  TRIGGER_INNER_DOMINO_COUNT,
  circleDominoCounts,
  fittingCircleCount,
  layoutCircleField,
  type CircleLayoutSettings,
  type CircleTriggerMethod,
} from "./layout";

/**
 * Level-1 element: concentric circles of standing dominoes, toppling from the
 * center outward. Where every domino goes is `layout.ts`'s business; this
 * module is the element's stored properties and its side of the element
 * contract (object-types/base.ts).
 *
 * Like a field, a circle field is described twice over: by its circles (how
 * many, and how they are spaced) and by a physical size, `outerRadius`, which
 * is what its one resize handle drags. The circles are what is built; the
 * radius follows them after every edit in the properties dialog
 * (`normalizeCircleField`), while a handle drag sets the radius and fits the
 * circles inside it, leaving the gap to the next circle out visible.
 *
 * The dominoes live in the dominoes store, keyed by this DDObject's id, and are
 * regenerated from these properties by the modeller. Their positions there are
 * measured from the lower-left corner of `bounds()`, as every element's are,
 * which for a circle field moves whenever the radius changes; the modeller
 * regenerates on any change, so that costs nothing extra.
 */
export interface CircleFieldDDObject extends DDObjectBase {
  type: "circleField";

  /** Which kind of domino the field is made of; fixed once it is created, as for a field. */
  formFactor: FormFactorId;

  /** How the topple is started in the middle (see `CircleTriggerMethod`). */
  triggerMethod: CircleTriggerMethod;

  /** How many circles, counting the circle of 8 but not the domino trigger's seven inside it. */
  circleCount: number;

  /** How many more dominoes each circle has than the one inside it. */
  dominoesAddedPerCircle: CircleGrowth;

  /** The space between neighbours in a circle, measured between their inner corners (mm). */
  dominoSpacing: number;

  /** The least space either side of each circle's trigger-line domino (mm). Unused by "centerDevice". */
  triggerSpacing: number;

  /** The least gap between neighbouring circles, face to face (mm). */
  minCircleGap: number;

  /**
   * The middle of the field on the build plane (mm). Every domino is placed
   * from it, so it is also the point a picture laid over the field is kept
   * against (`dominoLayoutAnchor`); it moves only when the whole field does.
   */
  center: Position;

  /**
   * How far the field reaches from its center (mm): the radius its resize
   * handle sits at. After an edit in the properties dialog it is exactly the
   * reach of the outermost dominoes; after a handle drag it can be more, by up
   * to the room the next circle out needs.
   */
  outerRadius: number;
}

/** How many dominoes a circle may add over the one inside it. */
export type CircleGrowth = (typeof CIRCLE_GROWTH_CHOICES)[number];

// The spacings a new circle field starts with, in domino thicknesses, so they
// suit whichever domino size it is made of.
const DEFAULT_SPACING_IN_THICKNESSES = 1;
const DEFAULT_TRIGGER_SPACING_IN_THICKNESSES = 1.5;
const DEFAULT_CIRCLE_GAP_IN_THICKNESSES = 1;

/** How many circles a circle field made by create() has. */
const DEFAULT_CIRCLE_COUNT = 6;

/** The settings a new circle field starts with, before its circles are counted. */
const circleFieldDefaults = (formFactor: FormFactorId) => {
  const { thickness } = getFormFactorSize(formFactor);
  return {
    formFactor,
    triggerMethod: CIRCLE_TRIGGER_METHODS[0],
    dominoesAddedPerCircle: CIRCLE_GROWTH_CHOICES[0] as CircleGrowth,
    dominoSpacing: thickness * DEFAULT_SPACING_IN_THICKNESSES,
    triggerSpacing: thickness * DEFAULT_TRIGGER_SPACING_IN_THICKNESSES,
    minCircleGap: thickness * DEFAULT_CIRCLE_GAP_IN_THICKNESSES,
  };
};

/** The properties that decide where the dominoes go. */
type CircleLayoutFields = Pick<
  CircleFieldDDObject,
  | "formFactor"
  | "triggerMethod"
  | "circleCount"
  | "dominoesAddedPerCircle"
  | "dominoSpacing"
  | "triggerSpacing"
  | "minCircleGap"
>;

/** What `layout.ts` needs, from the element's properties and its domino size. */
export function circleLayoutSettings(circleField: CircleLayoutFields): CircleLayoutSettings {
  const size = getFormFactorSize(circleField.formFactor);
  return {
    dominoWidth: size.width,
    dominoThickness: size.thickness,
    triggerMethod: circleField.triggerMethod,
    circleCount: circleField.circleCount,
    dominoSpacing: circleField.dominoSpacing,
    triggerSpacing: circleField.triggerSpacing,
    minCircleGap: circleField.minCircleGap,
    dominoesAddedPerCircle: circleField.dominoesAddedPerCircle,
  };
}

/**
 * The radius put back on the outermost dominoes. Every change made in the
 * properties dialog goes through this, like a field's normalizeField, so the
 * handle sits on the field again after the circles change.
 */
export function normalizeCircleField<T extends CircleLayoutFields & Pick<CircleFieldDDObject, "outerRadius">>(
  circleField: T,
): T {
  return { ...circleField, outerRadius: layoutCircleField(circleLayoutSettings(circleField)).outerReach };
}

/**
 * As many circles as fit inside `radius`, with the radius then put on the
 * outermost of them. Used when a circle field is given by a size rather than a
 * count: drawn on the build plane, or given another domino size while it is
 * still being created. May leave no circles at all, which the callers refuse.
 */
function fitCirclesToRadius<T extends CircleLayoutFields & Pick<CircleFieldDDObject, "outerRadius">>(
  circleField: T,
  radius: number,
): T {
  const circleCount = fittingCircleCount(circleLayoutSettings(circleField), radius);
  return normalizeCircleField({ ...circleField, circleCount });
}

/**
 * The radius of the circle a creation drag draws: from the press (the center)
 * to the pointer, but no further than the nearest edge of the build plane,
 * since a new element must lie wholly on it. The preview, the creation and the
 * dialog's refit all read this, so the three agree.
 */
export function drawnCircleRadius(drag: CreationDrag, planeBounds: Bounds): number {
  const { start, end } = drag;
  return Math.min(
    Math.hypot(end.x - start.x, end.y - start.y),
    start.x - planeBounds.x,
    planeBounds.x + planeBounds.width - start.x,
    start.y - planeBounds.y,
    planeBounds.y + planeBounds.height - start.y,
  );
}

/**
 * A circle field still being created, redrawn in another domino size: that
 * size's own default spacings, and the circles fitted afresh to the radius the
 * user drew (`drawnRadius`, from drawnCircleRadius). Only for the dialog that
 * opens straight after one is drawn; an existing field's domino size can't
 * change, since its colors belong to the old size's inventory entries. At
 * least the circle of 8 is kept, so a circle too small for the new size still
 * leaves a field to see.
 */
export function refitCircleFieldFormFactor(
  circleField: CircleFieldDDObject,
  formFactor: FormFactorId,
  drawnRadius: number,
): CircleFieldDDObject {
  const defaults = circleFieldDefaults(formFactor);
  const fitted = fitCirclesToRadius(
    {
      ...circleField,
      formFactor,
      dominoSpacing: defaults.dominoSpacing,
      triggerSpacing: defaults.triggerSpacing,
      minCircleGap: defaults.minCircleGap,
    },
    drawnRadius,
  );
  return normalizeCircleField({ ...fitted, circleCount: Math.max(1, fitted.circleCount) });
}

/** The square holding the field's circle of `outerRadius`. */
const circleFieldBounds = (circleField: CircleFieldDDObject): Bounds => ({
  x: circleField.center.x - circleField.outerRadius,
  y: circleField.center.y - circleField.outerRadius,
  width: 2 * circleField.outerRadius,
  height: 2 * circleField.outerRadius,
});

// ── Naming the dominoes ──
//
// The dominoes are stored circle by circle, innermost first, each circle's
// counter-clockwise from its bottom domino (the one on the trigger line): the
// order layoutCircleField gives them in, which the modeller writes them in.
// Circles are numbered as layout.ts numbers them: the circle of 8 is circle 1
// in every method, and the domino trigger's seven are circle 0.

/** One circle's dominoes in the stored order: which circle, where it starts, and how many. */
interface CircleRun {
  circleNumber: number;
  firstIndex: number;
  dominoCount: number;
}

/**
 * The runs worked out once per version of the element. The store gives an
 * element a new object whenever it changes, so an object key can never hand
 * back runs for old settings, and the WeakMap lets go of them with the object.
 */
const circleRunsCache = new WeakMap<CircleFieldDDObject, CircleRun[]>();

/** Every circle's run, innermost first. Needs only the counts, not the layout. */
function circleRuns(circleField: CircleFieldDDObject): CircleRun[] {
  const cached = circleRunsCache.get(circleField);
  if (cached) return cached;

  const runs: CircleRun[] = [];
  let firstIndex = 0;
  // The domino trigger's seven come first.
  if (circleField.triggerMethod === "dominoTrigger") {
    runs.push({ circleNumber: 0, firstIndex, dominoCount: TRIGGER_INNER_DOMINO_COUNT });
    firstIndex += TRIGGER_INNER_DOMINO_COUNT;
  }
  // Then each circle from the 8 outward.
  const counts = circleDominoCounts(circleLayoutSettings(circleField));
  for (let circleIndex = 0; circleIndex < counts.length; circleIndex++) {
    runs.push({ circleNumber: circleIndex + 1, firstIndex, dominoCount: counts[circleIndex] });
    firstIndex += counts[circleIndex];
  }

  circleRunsCache.set(circleField, runs);
  return runs;
}

/** The run holding the domino at `flatIndex`, found by halving (binary search) over the runs' first indices. */
function runHoldingIndex(circleField: CircleFieldDDObject, flatIndex: number): CircleRun {
  const runs = circleRuns(circleField);
  let low = 0;
  let high = runs.length - 1;
  // Narrow to the last run starting at or before the index.
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (runs[middle].firstIndex <= flatIndex) low = middle;
    else high = middle - 1;
  }
  return runs[low];
}

/** The run of circle `circleNumber`, or undefined when the field has no such circle. */
function runOfCircle(circleField: CircleFieldDDObject, circleNumber: number): CircleRun | undefined {
  const runs = circleRuns(circleField);
  // A field with no circles at all (only a hand-edited file can make one) has
  // no run for any circle.
  if (runs.length === 0) return undefined;
  // Circle numbers count up from the first run's without a gap.
  return runs[circleNumber - runs[0].circleNumber];
}

/**
 * Where each quarter of a circle of `dominoCount` starts, as places round it:
 * the bottom domino (place 0), then the first domino on or past the right, top
 * and left axes, going counter-clockwise as the places do. A count that isn't a
 * multiple of four puts the middle of a space on the right and left axes
 * (layout.ts's CircleSideAxes), so rounding up takes the first domino after it.
 */
export function quarterStartPlaces(dominoCount: number): number[] {
  return [0, Math.ceil(dominoCount / 4), dominoCount / 2, Math.ceil((3 * dominoCount) / 4)];
}

/**
 * A circle field's cell id packs the circle and the place round it into one
 * number, for use as a Map key. Neither depends on the field's size or
 * spacing, so a domino keeps its color when circles are added or taken away
 * outside it, or the spacing changes. This packing is private to this module.
 */
const CELL_ID_PLACES_PER_CIRCLE = 1_000_000;
const packCircleCellId = (circleNumber: number, place: number) =>
  circleNumber * CELL_ID_PLACES_PER_CIRCLE + place;

export const circleFieldDefinition: DDObjectTypeDefinition<CircleFieldDDObject> = {
  type: "circleField",
  icon: RiDiscLine,
  defaultName: "Circle Field",
  create: (id) =>
    normalizeCircleField({
      id,
      type: "circleField",
      name: "Circle Field",
      ...circleFieldDefaults(DEFAULT_FORM_FACTOR_ID),
      circleCount: DEFAULT_CIRCLE_COUNT,
      center: { x: 0, y: 0 },
      outerRadius: 0,
    }),

  editor: CircleFieldEditor,
  elementStorage: {
    typeVersion: "1.0",
    writePropertyFields: (circleField) => ({
      formFactor: circleField.formFactor,
      triggerMethod: circleField.triggerMethod,
      circleCount: circleField.circleCount,
      dominoesAddedPerCircle: circleField.dominoesAddedPerCircle,
      dominoSpacing: circleField.dominoSpacing,
      triggerSpacing: circleField.triggerSpacing,
      minCircleGap: circleField.minCircleGap,
      center: { x: circleField.center.x, y: circleField.center.y },
      outerRadius: circleField.outerRadius,
    }),
    // Read exactly as saved; in particular the radius is not put back on the
    // dominoes, since after a handle drag it legitimately sits outside them.
    readPropertyFields: (propertyFields, { id, name }) => ({
      id,
      type: "circleField",
      name,
      formFactor: readOneOf(propertyFields, "formFactor", FORM_FACTOR_IDS, id),
      triggerMethod: readOneOf(propertyFields, "triggerMethod", CIRCLE_TRIGGER_METHODS, id),
      circleCount: readCount(propertyFields, "circleCount", id),
      dominoesAddedPerCircle: readNumberOneOf(
        propertyFields,
        "dominoesAddedPerCircle",
        CIRCLE_GROWTH_CHOICES,
        id,
      ),
      dominoSpacing: readNumber(propertyFields, "dominoSpacing", id),
      triggerSpacing: readNumber(propertyFields, "triggerSpacing", id),
      minCircleGap: readNumber(propertyFields, "minCircleGap", id),
      center: readPosition(propertyFields, "center", id),
      outerRadius: readNumber(propertyFields, "outerRadius", id),
    }),
  },
  modeller: CircleFieldModeller,
  dominoColorable: true,
  dominoFormFactor: (circleField) => circleField.formFactor,

  // No dominoExpansion: the room round each domino differs from circle to
  // circle and between the trigger spaces and the rest, so there is no one
  // amount to grow by. Leaving it out is also what turns Expand off. No
  // snapShapePoint either: a circle field has no grid for a shape to snap to.

  dominoCellId: (circleField, flatIndex) => {
    const run = runHoldingIndex(circleField, flatIndex);
    return packCircleCellId(run.circleNumber, flatIndex - run.firstIndex);
  },

  // One run per circle, innermost first, starting at its trigger-line domino
  // and going round counter-clockwise along the "domino" dimension.
  dominoColorStorage: {
    dimensionNames: ["circle", "domino"],
    readColorRuns: (circleField, colorByCell, visit) => {
      const runs = circleRuns(circleField);
      // One pair of arrays for the whole walk, refilled for every circle. The
      // outermost circle has the most dominoes.
      const dimensionsIndex = new Int32Array(2);
      const colors = new Uint32Array(Math.max(0, ...runs.map((run) => run.dominoCount)));
      for (const run of runs) {
        for (let place = 0; place < run.dominoCount; place++) {
          colors[place] = colorByCell.get(packCircleCellId(run.circleNumber, place)) ?? 0;
        }
        dimensionsIndex[0] = run.circleNumber;
        dimensionsIndex[1] = 0;
        visit(dimensionsIndex, colors, run.dominoCount);
      }
    },
    writeColorRun: (_circleField, colorByCell, dimensionsIndex, colors, count) => {
      const circleNumber = dimensionsIndex[0];
      const firstPlace = dimensionsIndex[1];
      for (let k = 0; k < count; k++) {
        const cellId = packCircleCellId(circleNumber, firstPlace + k);
        if (colors[k] === 0) colorByCell.delete(cellId);
        else colorByCell.set(cellId, colors[k]);
      }
    },
  },

  // Row is the circle and column the place round it (see base.ts's contract).
  // The row is the circle number made negative, so the innermost circle has the
  // highest row: a build plan prints its highest row first, and a builder sets
  // a circle field up from the middle outward.
  dominoRowCol: (circleField, flatIndex) => {
    const run = runHoldingIndex(circleField, flatIndex);
    return { row: -run.circleNumber, col: flatIndex - run.firstIndex };
  },
  // A column past either end of a circle wraps round it, so a pattern pasted
  // onto a circle carries on round the ring rather than stopping at the
  // trigger line. A row that is no circle is refused.
  dominoIndexAt: (circleField, row, col) => {
    const run = runOfCircle(circleField, -row);
    if (!run) return undefined;
    const place = ((col % run.dominoCount) + run.dominoCount) % run.dominoCount;
    return run.firstIndex + place;
  },

  // A circle isn't a grid on the page: its Layout prints whole on one page,
  // and its circles are batched by quarter, the way a builder sets one up —
  // first the dominoes along the four lines out from the center, then the
  // quarters between them.
  nonGridBuildPlan: {
    rowName: "Circle",
    rowNamePlural: "Circles",
    numberingExplanation:
      "Each row is one circle, numbered from 1 at the center. Each row starts at its circle's " +
      "bottom domino and goes counterclockwise around it, so only the largest circle fills every column.",
    batchRule: "one per quarter circle, starting at the bottom",
    batchStartColumns: (circleField, row) => {
      const run = runOfCircle(circleField, -row);
      // The domino trigger's seven aren't a circle, so they are one batch.
      if (!run || run.circleNumber === 0) return [0];
      return quarterStartPlaces(run.dominoCount);
    },
    // A circle goes counterclockwise from its bottom domino, so its quarters
    // come in this order.
    batchPages: {
      optionLabel: "Four quarter pages",
      names: ["Lower right quarter", "Upper right quarter", "Upper left quarter", "Lower left quarter"],
    },
    // The four lines out from the center, as two lines right across the field,
    // reaching as far as the outermost dominoes do.
    layoutGuideLines: (circleField) => {
      const reach = layoutCircleField(circleLayoutSettings(circleField)).outerReach;
      // The center, in the same terms as the domino positions: measured from
      // the lower left of the square round outerRadius.
      const middle = circleField.outerRadius;
      return [
        { from: { x: middle - reach, y: middle }, to: { x: middle + reach, y: middle } },
        { from: { x: middle, y: middle - reach }, to: { x: middle, y: middle + reach } },
      ];
    },
  },

  // How far each circle is from the center, for marking out with a ruler
  // along the line up from it, where every circle has a domino. Grouped in
  // fours, so a builder can keep their place in a long list.
  layoutMarkings: (circleField) => ({
    title: "Circle dimensions",
    order: "from inside out",
    howMeasured:
      "Measured from the center to the middle of each circle's dominoes, along the line straight " +
      "up from the center.",
    // The domino trigger's seven aren't a circle, so they have no radius.
    distancesMm: layoutCircleField(circleLayoutSettings(circleField))
      .circles.flatMap((circle) => (circle.radius === undefined ? [] : [circle.radius])),
    groupSize: 4,
  }),

  // Every domino is placed from the center, and it moves only when the whole
  // field does, so a picture kept against it stays on its dominoes through a
  // resize.
  dominoLayoutAnchor: (circleField) => ({ x: circleField.center.x, y: circleField.center.y }),

  bounds: circleFieldBounds,
  // Its bounds() are the square round its outer circle, so turning it never
  // changes the room it takes.
  footprintIsRound: true,

  // Drawn from the center outward: the press is the center and the pointer is
  // on the edge. As many circles as fit inside are made.
  createByDrag: {
    Preview: CircleFieldCreationPreview,
    create: (drag, { formFactor, planeBounds }) => {
      const fitted = fitCirclesToRadius(
        { ...circleFieldDefaults(formFactor), circleCount: 0, outerRadius: 0 },
        drawnCircleRadius(drag, planeBounds),
      );
      if (fitted.circleCount < 1) return undefined;
      return { ...fitted, center: { x: drag.start.x, y: drag.start.y } };
    },
  },

  // A move (no handle) keeps the size and shifts the center with the square.
  //
  // A resize, from any of the eight handles, keeps the center still, so the
  // dominoes already laid stay where they are and the field stays round. The
  // new radius is the distance from the center to the edge the handle drags.
  // A corner handle drags two edges, and takes the average of the two: the
  // radius whose square has its corner nearest the dragged corner. The circles
  // are then fitted inside that radius, and a radius too small for the circle
  // of 8 is refused.
  setBounds: (circleField, bounds, handle) => {
    if (!handle) {
      const current = circleFieldBounds(circleField);
      return {
        center: {
          x: circleField.center.x + (bounds.x - current.x),
          y: circleField.center.y + (bounds.y - current.y),
        },
      };
    }

    // The distance from the center to each edge the handle drags.
    const draggedEdgeDistances: number[] = [];
    if (handle.includes("e")) draggedEdgeDistances.push(bounds.x + bounds.width - circleField.center.x);
    if (handle.includes("w")) draggedEdgeDistances.push(circleField.center.x - bounds.x);
    if (handle.includes("n")) draggedEdgeDistances.push(bounds.y + bounds.height - circleField.center.y);
    if (handle.includes("s")) draggedEdgeDistances.push(circleField.center.y - bounds.y);
    const outerRadius =
      draggedEdgeDistances.reduce((total, distance) => total + distance, 0) / draggedEdgeDistances.length;

    const circleCount = fittingCircleCount(circleLayoutSettings(circleField), outerRadius);
    if (circleCount < 1) return undefined;
    return { outerRadius, circleCount };
  },
};
