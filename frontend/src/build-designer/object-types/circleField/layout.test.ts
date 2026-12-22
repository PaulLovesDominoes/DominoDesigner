import { describe, expect, it } from "vitest";

import { FORM_FACTORS, getFormFactorSize } from "../../../form-factors/registry";
import {
  CIRCLE_GROWTH_CHOICES,
  circleDominoCounts,
  dominoOverlap,
  findOverlaps,
  layoutCircleField,
  type CircleLayoutDomino,
  type CircleLayoutSettings,
  type CircleTriggerMethod,
} from "./layout";

const PRO = getFormFactorSize("dd:pro");

/** Settings for a pro field, with anything a test cares about overridden. */
function proSettings(overrides: Partial<CircleLayoutSettings> = {}): CircleLayoutSettings {
  return {
    dominoWidth: PRO.width,
    dominoThickness: PRO.thickness,
    triggerMethod: "dominoTrigger",
    circleCount: 6,
    dominoSpacing: PRO.thickness,
    triggerSpacing: 1.5 * PRO.thickness,
    minCircleGap: PRO.thickness,
    dominoesAddedPerCircle: 4,
    ...overrides,
  };
}

/** A domino's two inner corners: the ends of the face nearer the center. */
function innerCorners(domino: CircleLayoutDomino, settings: CircleLayoutSettings) {
  const innerFaceX = domino.x - (domino.directionX * settings.dominoThickness) / 2;
  const innerFaceY = domino.y - (domino.directionY * settings.dominoThickness) / 2;
  // Along the face is a quarter-turn round from the thickness direction.
  const alongX = (-domino.directionY * settings.dominoWidth) / 2;
  const alongY = (domino.directionX * settings.dominoWidth) / 2;
  return [
    { x: innerFaceX + alongX, y: innerFaceY + alongY },
    { x: innerFaceX - alongX, y: innerFaceY - alongY },
  ];
}

/** The space between two neighbours in a circle: their closest pair of inner corners. */
function spaceBetween(
  first: CircleLayoutDomino,
  second: CircleLayoutDomino,
  settings: CircleLayoutSettings,
): number {
  let closest = Infinity;
  for (const firstCorner of innerCorners(first, settings)) {
    for (const secondCorner of innerCorners(second, settings)) {
      closest = Math.min(closest, Math.hypot(firstCorner.x - secondCorner.x, firstCorner.y - secondCorner.y));
    }
  }
  return closest;
}

/** The angle, in degrees from +x between 0 and 180, that a domino's broad face runs at. */
function faceDegrees(domino: CircleLayoutDomino): number {
  const degrees = (Math.atan2(domino.directionY, domino.directionX) * 180) / Math.PI + 90;
  return ((degrees % 180) + 180) % 180;
}

describe("the domino trigger, at the size it was drawn", () => {
  const layout = layoutCircleField(proSettings());

  it("reproduces the drawing's seven inner dominoes", () => {
    // centers and face angles from notes/Circle Field Trigger.md, in the order
    // the layout lists them: counter-clockwise from the bottom one.
    const drawn = [
      { x: 0, y: -23.6061, face: 0 },
      { x: 24.5669, y: -9.3464, face: 81.281 },
      { x: 10.2802, y: -1.448, face: 127.5 },
      { x: 12.5665, y: 19.1139, face: 160.903 },
      { x: -12.5665, y: 19.1139, face: 19.097 },
      { x: -10.2802, y: -1.448, face: 52.5 },
      { x: -24.5669, y: -9.3464, face: 98.719 },
    ];
    const innerSeven = layout.circles[0];
    expect(innerSeven.circleNumber).toBe(0);
    expect(innerSeven.dominoes).toHaveLength(drawn.length);
    // Each domino where the drawing put it, turned the way it was drawn.
    drawn.forEach((expected, place) => {
      const domino = innerSeven.dominoes[place];
      expect(domino.x).toBeCloseTo(expected.x, 3);
      expect(domino.y).toBeCloseTo(expected.y, 3);
      expect(faceDegrees(domino)).toBeCloseTo(expected.face, 2);
    });
  });

  it("reproduces the drawing's circle of 8", () => {
    const circleOfEight = layout.circles[1];
    expect(circleOfEight.circleNumber).toBe(1);
    expect(circleOfEight.dominoes).toHaveLength(8);
    expect(circleOfEight.radius).toBeCloseTo(42.5, 6);
    // The first is the bottom one, and its face runs across.
    expect(circleOfEight.dominoes[0].x).toBeCloseTo(0, 6);
    expect(circleOfEight.dominoes[0].y).toBeCloseTo(-42.5, 6);
    expect(faceDegrees(circleOfEight.dominoes[0])).toBeCloseTo(0, 6);
  });

  it("puts the circle of 12 one thickness outside the 8 when the spacing would put it closer", () => {
    // With no spacing between neighbours, twelve dominoes would fit well inside
    // the 8's outer face, so the circle is pushed out to the minimum gap.
    const tight = layoutCircleField(proSettings({ dominoSpacing: 0 }));
    const circleOfTwelve = tight.circles[2];
    expect(circleOfTwelve.dominoes).toHaveLength(12);
    expect(circleOfTwelve.pushedOut).toBe(true);
    expect(circleOfTwelve.radius).toBeCloseTo(42.5 + PRO.thickness + PRO.thickness, 6);
  });
});

describe("the domino trigger, at other sizes", () => {
  // The drawing's gap between each side domino (#22, #21) and the one just
  // inside it (#27, #26), which every size keeps in proportion to its width.
  const drawingSeven = layoutCircleField(proSettings()).circles[0].dominoes;
  const drawingGap = -dominoOverlap(drawingSeven[1], drawingSeven[2], proSettings());

  for (const formFactorId of Object.keys(FORM_FACTORS) as Array<keyof typeof FORM_FACTORS>) {
    const size = getFormFactorSize(formFactorId);
    const settings = proSettings({ dominoWidth: size.width, dominoThickness: size.thickness });
    const seven = layoutCircleField(settings).circles[0].dominoes;

    it(`${formFactorId}: the side dominoes keep the drawing's gap to the ones inside them`, () => {
      const wantedGap = (drawingGap * size.width) / PRO.width;
      // At least the drawing's gap on both sides; exactly it where they had to
      // slide, and more where the size left them further apart than drawn.
      expect(-dominoOverlap(seven[1], seven[2], settings)).toBeGreaterThanOrEqual(wantedGap - 1e-6);
      expect(-dominoOverlap(seven[6], seven[5], settings)).toBeGreaterThanOrEqual(wantedGap - 1e-6);
    });

    it(`${formFactorId}: the side dominoes only slide sideways, and stay mirror images`, () => {
      const scale = size.width / PRO.width;
      // The height of a domino's inner-face midpoint, which scaling keeps in
      // proportion to the drawing; a slide sideways leaves it alone.
      const innerFaceY = (domino: CircleLayoutDomino, thickness: number) =>
        domino.y - (domino.directionY * thickness) / 2;
      expect(innerFaceY(seven[1], size.thickness)).toBeCloseTo(
        innerFaceY(drawingSeven[1], PRO.thickness) * scale,
        9,
      );
      // Turned as drawn.
      expect(seven[1].directionX).toBeCloseTo(drawingSeven[1].directionX, 9);
      expect(seven[1].directionY).toBeCloseTo(drawingSeven[1].directionY, 9);
      // The left one is the right one mirrored across the vertical axis.
      expect(seven[6].x).toBeCloseTo(-seven[1].x, 9);
      expect(seven[6].y).toBeCloseTo(seven[1].y, 9);
    });
  }
});

describe("circle counts", () => {
  it("grow by four from the 8", () => {
    expect(circleDominoCounts(proSettings({ circleCount: 5 }))).toEqual([8, 12, 16, 20, 24]);
  });

  it("can grow by six instead", () => {
    expect(circleDominoCounts(proSettings({ dominoesAddedPerCircle: 6, circleCount: 5 }))).toEqual([
      8, 14, 20, 26, 32,
    ]);
  });

  it("give the layout one circle per count, plus the trigger's seven", () => {
    const layout = layoutCircleField(proSettings({ circleCount: 5 }));
    expect(layout.circles.map((circle) => circle.dominoes.length)).toEqual([7, 8, 12, 16, 20, 24]);
    expect(layout.dominoCount).toBe(7 + 8 + 12 + 16 + 20 + 24);
  });
});

describe("growing by six", () => {
  it("steps evenly from circle to circle, whether a circle's sides hold a domino or a space", () => {
    // Circles of 14, 26, … have a space on the side axes, and 20, 32, … a
    // domino. Both are spaced in quarters, so the trigger line's wide spaces
    // cost them the same and none sits further out than the trend. The steps
    // shrink slightly as circles get bigger, but never jump back up.
    const layout = layoutCircleField(proSettings({ circleCount: 12, dominoesAddedPerCircle: 6 }));
    const ruledCircles = layout.circles.filter((circle) => !circle.fixed);
    expect(ruledCircles.some((circle) => circle.pushedOut)).toBe(false);
    for (let circleIndex = 2; circleIndex < ruledCircles.length; circleIndex++) {
      const step = ruledCircles[circleIndex].radius! - ruledCircles[circleIndex - 1].radius!;
      const stepBefore = ruledCircles[circleIndex - 1].radius! - ruledCircles[circleIndex - 2].radius!;
      expect(step).toBeLessThanOrEqual(stepBefore + 1e-9);
    }
  });
});

describe("the rules hold for every size, method and spacing", () => {
  const methods: CircleTriggerMethod[] = ["dominoTrigger", "lever", "centerDevice"];
  const formFactorIds = Object.keys(FORM_FACTORS) as Array<keyof typeof FORM_FACTORS>;

  // Every combination, each checked for overlaps, spacing, gaps and axes.
  for (const formFactorId of formFactorIds) {
    const size = getFormFactorSize(formFactorId);
    for (const triggerMethod of methods) {
      for (const spacingInThicknesses of [0, 1, 1.5]) {
        for (const dominoesAddedPerCircle of CIRCLE_GROWTH_CHOICES) {
          const settings: CircleLayoutSettings = {
            dominoWidth: size.width,
            dominoThickness: size.thickness,
            triggerMethod,
            circleCount: 8,
            dominoSpacing: spacingInThicknesses * size.thickness,
            triggerSpacing: 1.5 * size.thickness,
            minCircleGap: size.thickness,
            dominoesAddedPerCircle,
          };
          const name = `${formFactorId}, ${triggerMethod}, spacing ${spacingInThicknesses}t, growing by ${dominoesAddedPerCircle}`;
          const layout = layoutCircleField(settings);
          const ruledCircles = layout.circles.filter((circle) => !circle.fixed);

          it(`${name}: no two dominoes overlap`, () => {
            expect(findOverlaps(layout, settings)).toEqual([]);
          });

          it(`${name}: no space between neighbours is below the spacing`, () => {
            // Every pair of neighbours, including the last and the first.
            for (const circle of ruledCircles) {
              const count = circle.dominoes.length;
              for (let place = 0; place < count; place++) {
                const space = spaceBetween(
                  circle.dominoes[place],
                  circle.dominoes[(place + 1) % count],
                  settings,
                );
                expect(space).toBeGreaterThanOrEqual(settings.dominoSpacing - 1e-6);
              }
            }
          });

          it(`${name}: no circle is closer than the minimum gap to the one inside it`, () => {
            for (const circle of ruledCircles) {
              if (circle.gapToCircleInside === undefined) continue;
              expect(circle.gapToCircleInside).toBeGreaterThanOrEqual(settings.minCircleGap - 1e-6);
            }
          });

          it(`${name}: every circle is square to the axes`, () => {
            for (const circle of ruledCircles) {
              const count = circle.dominoes.length;
              // A domino on each side axis when the count is a multiple of
              // four, otherwise the middle of a space.
              expect(circle.sideAxes).toBe(count % 4 === 0 ? "dominoes" : "spaces");
              // A domino at the bottom and the top of every circle.
              expect(circle.dominoes[0].x).toBeCloseTo(0, 9);
              expect(circle.dominoes[0].y).toBeLessThan(0);
              expect(circle.dominoes[count / 2].x).toBeCloseTo(0, 9);
              expect(circle.dominoes[count / 2].y).toBeGreaterThan(0);
              if (circle.sideAxes === "dominoes") {
                expect(circle.dominoes[count / 4].y).toBeCloseTo(0, 9);
                expect(circle.dominoes[(3 * count) / 4].y).toBeCloseTo(0, 9);
              }
              // A space on a side axis has the axis through its middle: the
              // dominoes either side of it are mirror images across it.
              if (circle.sideAxes === "spaces") {
                // The pair either side of the right axis, then of the left.
                const sideAxisPairs = [
                  [(count - 2) / 4, (count + 2) / 4],
                  [(3 * count - 2) / 4, (3 * count + 2) / 4],
                ];
                for (const [firstPlace, secondPlace] of sideAxisPairs) {
                  const [first, second] = [circle.dominoes[firstPlace], circle.dominoes[secondPlace]];
                  expect(first.x).toBeCloseTo(second.x, 9);
                  expect(first.y).toBeCloseTo(-second.y, 9);
                  // Off the axis, so it really is a space on it, not a domino.
                  expect(Math.abs(first.y)).toBeGreaterThan(settings.dominoWidth / 2);
                }
              }
            }
          });

          if (triggerMethod !== "centerDevice") {
            it(`${name}: the trigger line's domino has its own spacing either side`, () => {
              const triggerSpacing = Math.max(settings.triggerSpacing, settings.dominoSpacing);
              for (const circle of ruledCircles) {
                const count = circle.dominoes.length;
                const [bottom, nextRound, lastRound] = [
                  circle.dominoes[0],
                  circle.dominoes[1],
                  circle.dominoes[count - 1],
                ];
                expect(spaceBetween(bottom, nextRound, settings)).toBeCloseTo(triggerSpacing, 6);
                expect(spaceBetween(lastRound, bottom, settings)).toBeCloseTo(triggerSpacing, 6);
              }
            });
          }
        }
      }
    }
  }
});
