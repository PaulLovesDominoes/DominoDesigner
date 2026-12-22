/**
 * Where every domino of a circle field goes: the pure geometry, with nothing
 * imported but types, so it runs the same in a unit test, in the element's
 * modeller and in the standalone preview page that bundles it.
 *
 * A circle field is concentric circles of standing dominoes, each with its broad
 * face along its circle (tangential) and its thickness pointing out from the
 * center, which is the way it falls: the topple starts in the middle and runs
 * outward. Builders lay a field out from four straight lines out from the
 * center, so every circle is spaced a quarter at a time with its bottom and top
 * dominoes on the vertical axis. Circles grow by four dominoes each (8, 12, 16,
 * …), putting a domino on the left and right axes too, or by six (8, 14, 20, …),
 * which gives each quarter one and a half more dominoes than the last, so every
 * other circle has the middle of a space on the left and right axes instead.
 *
 * Terms used throughout:
 * - A domino's **radius** is the distance from the field's center to the
 *   domino's center. Every domino in a circle has the same one.
 * - Its **inner face** is the broad face nearer the center, and its two **inner
 *   corners** are that face's ends. Neighbours in a circle come closest at their
 *   inner corners, so that is where the spacing between them is measured.
 * - The **trigger line** is the line of dominoes that brings the topple in from
 *   outside the field. It always runs up the bottom of the field to the center,
 *   so the bottom domino of every circle stands on it, and the dominoes either
 *   side of it are kept further away so the line can't knock them over early.
 * - The **gap between circles** is measured face to face along a radius: from a
 *   domino's outer face to the next circle's inner face.
 *
 * Positions are in mm with y up, centered on the field's center (0, 0).
 */

/** How the topple is started in the middle of the field. */
export type CircleTriggerMethod =
  /**
   * The seven-domino trigger from `notes/Circle Field Trigger.md`, with its own
   * fixed circle of 8 around it. The trigger line runs into it from the bottom.
   */
  | "dominoTrigger"
  /**
   * An empty center holding a device (a printed lever) that the trigger line
   * trips, which knocks over the circle of 8.
   */
  | "lever"
  /**
   * An empty center with something dropped into it (a ball or a cone, pulled by
   * a thread). No dominoes come in from outside, so there is no trigger line
   * and no wider gaps for one.
   */
  | "centerDevice";

/** Every trigger method, in the order the element's editor offers them. */
export const CIRCLE_TRIGGER_METHODS: readonly CircleTriggerMethod[] = ["dominoTrigger", "lever", "centerDevice"];

/** Everything that decides a circle field's layout. All lengths in mm. */
export interface CircleLayoutSettings {
  /** The dominoes' broad face, which lies along each circle. */
  dominoWidth: number;
  /** The dominoes' thickness, which points out from the center. */
  dominoThickness: number;
  triggerMethod: CircleTriggerMethod;
  /** How many circles, counting the circle of 8 but not the trigger's seven. */
  circleCount: number;
  /** The space between neighbours in a circle, measured between inner corners. */
  dominoSpacing: number;
  /**
   * The least space either side of each circle's trigger-line domino. Only used
   * when the method has a trigger line. A value smaller than `dominoSpacing`
   * counts as `dominoSpacing`, since the trigger line never needs less room.
   */
  triggerSpacing: number;
  /**
   * The least gap between neighbouring circles, face to face. A circle that the
   * spacing alone would put closer than this is pushed outward, and the extra
   * room goes into the spaces between its dominoes.
   */
  minCircleGap: number;
  /**
   * How many more dominoes each circle has than the one inside it, so the
   * counts are 8, then 8 plus this, plus twice this, and so on. Must be even, so
   * every circle's count is and its top domino lands on the axis; the element
   * offers `CIRCLE_GROWTH_CHOICES`.
   */
  dominoesAddedPerCircle: number;
}

/** The numbers of dominoes a circle may add over the one inside it. */
export const CIRCLE_GROWTH_CHOICES = [4, 6] as const;

/** One domino: its center and the direction its thickness points (a unit vector). */
export interface CircleLayoutDomino {
  x: number;
  y: number;
  /**
   * Which way the domino's thickness points, as a unit vector. Stored as a
   * direction rather than an angle so nothing that uses it needs to call cos or
   * sin for every domino.
   */
  directionX: number;
  directionY: number;
}

/**
 * What a circle has on its left and right axes: a domino when its count is a
 * multiple of four, or else the middle of a space, when each quarter holds a
 * whole number of dominoes and a half. Every circle has a domino on the bottom
 * and top axes.
 */
export type CircleSideAxes = "dominoes" | "spaces";

/** One circle of the layout, with the measurements the preview reports. */
export interface CircleLayoutCircle {
  /**
   * The circle's number: 1 is the circle of 8 in every method, counting outward;
   * 0 is the seven dominoes of the domino trigger.
   */
  circleNumber: number;
  /**
   * The dominoes, counter-clockwise from the bottom one, which is the trigger
   * line's when there is a trigger line.
   */
  dominoes: CircleLayoutDomino[];
  /** The radius of every domino in the circle. Undefined for the trigger's seven. */
  radius?: number;
  /** Face-to-face gap to the circle inside it. Undefined for the innermost circle. */
  gapToCircleInside?: number;
  /** The smallest and largest ordinary space between neighbours, inner corner to inner corner. */
  smallestSpacing?: number;
  largestSpacing?: number;
  /** The space either side of the trigger-line domino, when there is one. */
  triggerLineSpacing?: number;
  /** Whether the circle was pushed outward to keep `minCircleGap` from the circle inside it. */
  pushedOut: boolean;
  /** What sits on the left and right axes. Undefined for the trigger's seven, which isn't a circle. */
  sideAxes?: CircleSideAxes;
  /** Whether this circle is part of a fixed trigger drawing rather than laid out by the rules. */
  fixed: boolean;
}

export interface CircleLayout {
  circles: CircleLayoutCircle[];
  dominoCount: number;
  /** The furthest any domino reaches from the center: an outer corner of the last circle. */
  outerReach: number;
}

// ── The domino trigger drawing ──

/**
 * The size of domino the trigger drawing was made with. The drawing is scaled
 * from this to the element's own size (see `triggerDominoes`).
 */
const TRIGGER_DRAWING_DOMINO = { width: 24, thickness: 7.5 };

/**
 * The trigger drawing's seven inner dominoes, as measured from
 * `frontend/src/assets/Circle Field Trigger - Sketch 1.dwg` (and listed in
 * `notes/Circle Field Trigger.md`): each one's center, and the direction its
 * broad face runs in degrees from +x. Listed counter-clockwise from the bottom
 * domino, which is the one the trigger line runs into.
 */
const TRIGGER_DRAWING_INNER_SEVEN: ReadonlyArray<{ x: number; y: number; faceDegrees: number }> = [
  { x: 0, y: -23.6061, faceDegrees: 0 },
  { x: 24.5669, y: -9.3464, faceDegrees: 81.281 },
  { x: 10.2802, y: -1.448, faceDegrees: 127.5 },
  { x: 12.5665, y: 19.1139, faceDegrees: 160.903 },
  { x: -12.5665, y: 19.1139, faceDegrees: 19.097 },
  { x: -10.2802, y: -1.448, faceDegrees: 52.5 },
  { x: -24.5669, y: -9.3464, faceDegrees: 98.719 },
];

/** The radius of the trigger drawing's circle of 8, whose dominoes sit every 45°. */
const TRIGGER_DRAWING_EIGHT_RADIUS = 42.5;

/**
 * A domino placed from the trigger drawing, scaled to a domino of a different
 * size.
 *
 * Scaling every coordinate would scale the dominoes too, and thickness doesn't
 * scale in step with width between domino sizes. So each domino is kept as its
 * inner face instead: that face's midpoint is scaled by the ratio of widths, and
 * the new domino stands with its inner face on the scaled spot and its whole
 * thickness outward of it, putting its center half its own thickness further out.
 */
function scaledFromDrawing(
  drawingcenterX: number,
  drawingcenterY: number,
  faceDegrees: number,
  settings: CircleLayoutSettings,
): CircleLayoutDomino {
  // The domino's thickness runs at right angles to its face. Of the two ways
  // that can point, take the one heading away from the center — the side its
  // outer face is on.
  const faceRadians = (faceDegrees * Math.PI) / 180;
  let directionX = -Math.sin(faceRadians);
  let directionY = Math.cos(faceRadians);
  if (drawingcenterX * directionX + drawingcenterY * directionY < 0) {
    directionX = -directionX;
    directionY = -directionY;
  }

  // The inner face's midpoint in the drawing, half the drawing's thickness back
  // towards the center from the domino's center.
  const halfDrawingThickness = TRIGGER_DRAWING_DOMINO.thickness / 2;
  const innerFaceX = drawingcenterX - directionX * halfDrawingThickness;
  const innerFaceY = drawingcenterY - directionY * halfDrawingThickness;

  // Scale that point, then stand the new domino on it.
  const scale = settings.dominoWidth / TRIGGER_DRAWING_DOMINO.width;
  const halfThickness = settings.dominoThickness / 2;
  return {
    x: innerFaceX * scale + directionX * halfThickness,
    y: innerFaceY * scale + directionY * halfThickness,
    directionX,
    directionY,
  };
}

/**
 * The places, in `TRIGGER_DRAWING_INNER_SEVEN`, of the trigger's two side
 * dominoes (the drawing's #22 on the right and #21 on the left), and of the
 * domino just inside each that it nearly touches (#27 and #26).
 */
const RIGHT_SIDE_PLACE = 1;
const RIGHT_SIDE_NEIGHBOUR_PLACE = 2;
const LEFT_SIDE_PLACE = 6;

/**
 * How far the trigger's side dominoes must slide straight outward (right for
 * the right one, left for the left one) to keep the drawing's gap to the domino
 * just inside them.
 *
 * Scaling keeps each domino's inner face where the drawing has it, but a domino
 * size that is thicker for its width than the drawing's makes each domino reach
 * further outward than the drawing allowed for, and the side dominoes run into
 * their neighbours. Sliding them sideways restores the gap without moving them
 * off their line to the center. Zero for any size shaped like the drawing's own,
 * so the drawing's size is laid out exactly as drawn.
 */
function triggerSideShift(scaledSeven: CircleLayoutDomino[], settings: CircleLayoutSettings): number {
  // The gap the drawing has between the right side domino and its neighbour,
  // measured on the drawing itself, then scaled by width like everything else.
  const drawingSettings = {
    ...settings,
    dominoWidth: TRIGGER_DRAWING_DOMINO.width,
    dominoThickness: TRIGGER_DRAWING_DOMINO.thickness,
  };
  const drawnSide = TRIGGER_DRAWING_INNER_SEVEN[RIGHT_SIDE_PLACE];
  const drawnNeighbour = TRIGGER_DRAWING_INNER_SEVEN[RIGHT_SIDE_NEIGHBOUR_PLACE];
  const drawingGap = -dominoOverlap(
    scaledFromDrawing(drawnSide.x, drawnSide.y, drawnSide.faceDegrees, drawingSettings),
    scaledFromDrawing(drawnNeighbour.x, drawnNeighbour.y, drawnNeighbour.faceDegrees, drawingSettings),
    drawingSettings,
  );
  const wantedGap = (drawingGap * settings.dominoWidth) / TRIGGER_DRAWING_DOMINO.width;

  // The gap the scaled dominoes have as they stand, for a given slide.
  const side = scaledSeven[RIGHT_SIDE_PLACE];
  const neighbour = scaledSeven[RIGHT_SIDE_NEIGHBOUR_PLACE];
  const gapAfterSlide = (slide: number) =>
    -dominoOverlap({ ...side, x: side.x + slide }, neighbour, settings);
  // Already far enough apart (allowing for rounding): leave them where they are.
  if (gapAfterSlide(0) >= wantedGap - 1e-9) return 0;

  // Otherwise find the slide by halving the interval (bisection): the gap only
  // grows as the domino slides outward, and a slide of a whole domino width is
  // far more than any size needs.
  let tooLittle = 0;
  let enough = settings.dominoWidth;
  for (let step = 0; step < 60; step++) {
    const middle = (tooLittle + enough) / 2;
    if (gapAfterSlide(middle) < wantedGap) tooLittle = middle;
    else enough = middle;
  }
  return enough;
}

/** The domino trigger's seven inner dominoes, scaled to the element's dominoes. */
function triggerInnerSeven(settings: CircleLayoutSettings): CircleLayoutCircle {
  const dominoes = TRIGGER_DRAWING_INNER_SEVEN.map((drawingDomino) =>
    scaledFromDrawing(drawingDomino.x, drawingDomino.y, drawingDomino.faceDegrees, settings),
  );
  // Slide the two side dominoes apart where the size needs it. The drawing is
  // the same on both sides, so the left one moves as far as the right.
  const sideShift = triggerSideShift(dominoes, settings);
  dominoes[RIGHT_SIDE_PLACE] = { ...dominoes[RIGHT_SIDE_PLACE], x: dominoes[RIGHT_SIDE_PLACE].x + sideShift };
  dominoes[LEFT_SIDE_PLACE] = { ...dominoes[LEFT_SIDE_PLACE], x: dominoes[LEFT_SIDE_PLACE].x - sideShift };
  return {
    circleNumber: 0,
    dominoes,
    pushedOut: false,
    fixed: true,
  };
}

/** The domino trigger's own circle of 8, scaled to the element's dominoes. */
function triggerCircleOfEight(settings: CircleLayoutSettings): CircleLayoutCircle {
  const dominoes: CircleLayoutDomino[] = [];
  // Eight dominoes every 45°, counter-clockwise from the bottom one.
  for (let place = 0; place < 8; place++) {
    const polarRadians = (3 * Math.PI) / 2 + (place * Math.PI) / 4;
    const drawingX = TRIGGER_DRAWING_EIGHT_RADIUS * Math.cos(polarRadians);
    const drawingY = TRIGGER_DRAWING_EIGHT_RADIUS * Math.sin(polarRadians);
    // A face along the circle runs a quarter-turn round from the radius.
    const faceDegrees = (polarRadians * 180) / Math.PI + 90;
    dominoes.push(scaledFromDrawing(drawingX, drawingY, faceDegrees, settings));
  }
  // Evenly spaced, so every space between them is the same: an eighth of a turn
  // less the domino's own share.
  const radius = Math.hypot(dominoes[0].x, dominoes[0].y);
  const spacing = spacingFromAngle(
    Math.PI / 4 - 2 * cornerHalfAngle(radius, settings),
    radius,
    settings,
  );
  return {
    circleNumber: 1,
    dominoes,
    radius,
    smallestSpacing: spacing,
    largestSpacing: spacing,
    pushedOut: false,
    sideAxes: "dominoes",
    fixed: true,
  };
}

// ── Circle geometry ──

/**
 * Half the angle a domino's inner face takes up around the center, seen from
 * the center: the angle from the domino's own radius to either of its inner
 * corners.
 */
function cornerHalfAngle(radius: number, settings: CircleLayoutSettings): number {
  const innerFaceDistance = radius - settings.dominoThickness / 2;
  return Math.atan(settings.dominoWidth / 2 / innerFaceDistance);
}

/** How far a domino's inner corners are from the center. */
function innerCornerDistance(radius: number, settings: CircleLayoutSettings): number {
  return Math.hypot(radius - settings.dominoThickness / 2, settings.dominoWidth / 2);
}

/**
 * The angle round the center that a space of `spacing` mm between two
 * neighbours' inner corners takes up. Both corners are the same distance from
 * the center, so the space is a chord of that circle. Infinite when the corners
 * are too close to the center for a chord that long to fit at all.
 */
function spacingAngle(spacing: number, radius: number, settings: CircleLayoutSettings): number {
  const ratio = spacing / (2 * innerCornerDistance(radius, settings));
  return ratio > 1 ? Infinity : 2 * Math.asin(ratio);
}

/** The inverse of `spacingAngle`: the space in mm between inner corners for an angle. */
function spacingFromAngle(angle: number, radius: number, settings: CircleLayoutSettings): number {
  return 2 * innerCornerDistance(radius, settings) * Math.sin(angle / 2);
}

/**
 * One quarter of a circle, from one axis to the next, which has to fit a
 * quarter-turn on its own.
 *
 * `dominoCount` is how many dominoes' worth of angle it holds, and it holds the
 * same number of spaces' worth. Either can be a fraction: a quarter ends at an
 * axis, which cuts the domino or the space on it in half, and each half counts
 * towards the quarter it lies in. A quarter of a circle of 16 is half the bottom
 * domino, three whole ones and half the right one: four dominoes' worth. A
 * quarter of a circle of 14 is half the bottom domino and three whole ones, with
 * the space after the third cut in half by the right axis: three and a half.
 */
interface CircleQuarter {
  dominoCount: number;
  /** How many of the quarter's spaces are beside the trigger line. */
  triggerSpaceCount: number;
}

/** The angle a quarter's dominoes and spaces take up at `radius`, when every ordinary space is `dominoSpacing`. */
function angleNeeded(
  quarter: CircleQuarter,
  radius: number,
  settings: CircleLayoutSettings,
  triggerSpacing: number,
): number {
  const ordinarySpaceCount = quarter.dominoCount - quarter.triggerSpaceCount;
  return (
    quarter.dominoCount * 2 * cornerHalfAngle(radius, settings) +
    ordinarySpaceCount * spacingAngle(settings.dominoSpacing, radius, settings) +
    quarter.triggerSpaceCount * spacingAngle(triggerSpacing, radius, settings)
  );
}

/**
 * The smallest radius at which a quarter's dominoes and spaces fit a
 * quarter-turn. Found by halving the interval (bisection) rather than by
 * formula, since the angles involve both an arctangent and an arcsine of the
 * radius. The angle needed only ever shrinks as the radius grows, which is what
 * makes halving work.
 */
function smallestRadiusFor(
  quarter: CircleQuarter,
  settings: CircleLayoutSettings,
  triggerSpacing: number,
): number {
  const quarterTurn = Math.PI / 2;
  // Just outside the center every domino's face takes up nearly half a turn, far
  // more than a quarter has room for. Start the upper end well out and double
  // it until the quarter fits.
  let tooSmall = settings.dominoThickness / 2;
  let bigEnough = settings.dominoThickness + 4 * quarter.dominoCount * settings.dominoWidth;
  while (angleNeeded(quarter, bigEnough, settings, triggerSpacing) > quarterTurn) {
    tooSmall = bigEnough;
    bigEnough *= 2;
  }
  // Sixty halvings narrows any starting interval far below a micron.
  for (let step = 0; step < 60; step++) {
    const middle = (tooSmall + bigEnough) / 2;
    if (angleNeeded(quarter, middle, settings, triggerSpacing) > quarterTurn) tooSmall = middle;
    else bigEnough = middle;
  }
  return bigEnough;
}

/** Whether this method brings a trigger line into the field. */
const hasTriggerLine = (settings: CircleLayoutSettings) =>
  settings.triggerMethod !== "centerDevice";

/**
 * Lays out one circle from the rules: works out its radius from its count and
 * spacing, pushes it out if it comes too close to the circle inside it, then
 * walks round placing the dominoes. The count must be even (see
 * `dominoesAddedPerCircle`).
 */
function ruledCircle(
  circleNumber: number,
  dominoCount: number,
  previousRadius: number | undefined,
  settings: CircleLayoutSettings,
): CircleLayoutCircle {
  const triggerSpacing = Math.max(settings.triggerSpacing, settings.dominoSpacing);
  const withTriggerLine = hasTriggerLine(settings);
  // Each quarter's share of the dominoes, which ends in a half when the count
  // isn't a multiple of four (see `CircleQuarter`).
  const dominoesPerQuarter = dominoCount / 4;
  // When it does end in a half, the left and right axes each cut a space in
  // two, and that space is shared between a bottom quarter and a top one.
  const halfSpacesOnSideAxes = dominoCount % 4 === 2;
  const triggerSpacesInBottomQuarter = withTriggerLine ? 1 : 0;

  // Only a bottom quarter and a top quarter need checking: the circle is the
  // same on its left and right halves, and each bottom quarter holds one of the
  // trigger line's two spaces. Whichever needs the most room (a bottom one,
  // when the trigger spaces are wider than the rest) sets the radius for all
  // four, which is what keeps the steps between circles even whether a circle's
  // quarters end on a domino or in a space.
  const bottomQuarter: CircleQuarter = {
    dominoCount: dominoesPerQuarter,
    triggerSpaceCount: triggerSpacesInBottomQuarter,
  };
  const topQuarter: CircleQuarter = { dominoCount: dominoesPerQuarter, triggerSpaceCount: 0 };

  // The radius: the larger of what the two quarters need, then no closer to the
  // circle inside than the minimum gap allows.
  let radius = Math.max(
    smallestRadiusFor(bottomQuarter, settings, triggerSpacing),
    smallestRadiusFor(topQuarter, settings, triggerSpacing),
  );
  let pushedOut = false;
  if (previousRadius !== undefined) {
    const leastRadius = previousRadius + settings.dominoThickness + settings.minCircleGap;
    if (leastRadius > radius) {
      radius = leastRadius;
      pushedOut = true;
    }
  }

  // How big the spaces are. The trigger spaces keep their set size; whatever
  // angle is left over is shared equally by the ordinary spaces, which is how a
  // pushed-out circle (or a quarter without a trigger space) takes up its extra
  // room. So the bottom quarters' spaces can be smaller than the top ones'.
  const halfAngle = cornerHalfAngle(radius, settings);
  const dominoAngle = 2 * halfAngle;
  const triggerAngle = spacingAngle(triggerSpacing, radius, settings);
  // What a quarter-turn has left for spaces once its dominoes are in.
  const quarterAngleForSpaces = Math.PI / 2 - dominoesPerQuarter * dominoAngle;
  const bottomSpaceAngle =
    (quarterAngleForSpaces - triggerSpacesInBottomQuarter * triggerAngle) /
    (dominoesPerQuarter - triggerSpacesInBottomQuarter);
  // A space cut in half by a side axis is given the bottom quarter's size, so
  // the axis runs exactly through its middle, and the top quarter's own spaces
  // share what its half leaves.
  const sharedHalfSpaces = halfSpacesOnSideAxes ? 0.5 : 0;
  const topSpaceAngle =
    (quarterAngleForSpaces - sharedHalfSpaces * bottomSpaceAngle) /
    (dominoesPerQuarter - sharedHalfSpaces);
  const bottomSpacing = spacingFromAngle(bottomSpaceAngle, radius, settings);
  const topSpacing = spacingFromAngle(topSpaceAngle, radius, settings);

  // Walk counter-clockwise from the bottom domino placing each one, then
  // stepping across its half, the space after it, and the next one's half.
  const dominoes: CircleLayoutDomino[] = [];
  let polarAngle = (3 * Math.PI) / 2;
  for (let place = 0; place < dominoCount; place++) {
    const directionX = Math.cos(polarAngle);
    const directionY = Math.sin(polarAngle);
    dominoes.push({ x: radius * directionX, y: radius * directionY, directionX, directionY });

    // The space after this domino. The first and last spaces flank the bottom
    // domino, so they are the trigger line's. Otherwise it belongs to the
    // bottom half or the top half of the circle. The bottom half's spaces run
    // up to the one after domino `dominoCount / 4` (rounded down, when the
    // right axis cuts a space in two; that shared space counts as a bottom
    // one), and from the one after domino `(3 × dominoCount − 2) / 4` back
    // round to the bottom, which is the same on the left.
    const besideTriggerLine = withTriggerLine && (place === 0 || place === dominoCount - 1);
    const inBottomHalf = place < dominoCount / 4 || place >= (3 * dominoCount - 2) / 4;
    const spaceAngle = besideTriggerLine
      ? triggerAngle
      : inBottomHalf
        ? bottomSpaceAngle
        : topSpaceAngle;
    polarAngle += dominoAngle + spaceAngle;
  }

  return {
    circleNumber,
    dominoes,
    radius,
    gapToCircleInside:
      previousRadius === undefined ? undefined : radius - previousRadius - settings.dominoThickness,
    smallestSpacing: Math.min(bottomSpacing, topSpacing),
    largestSpacing: Math.max(bottomSpacing, topSpacing),
    triggerLineSpacing: withTriggerLine ? triggerSpacing : undefined,
    pushedOut,
    sideAxes: halfSpacesOnSideAxes ? "spaces" : "dominoes",
    fixed: false,
  };
}

/** How many dominoes the domino trigger has inside its circle of 8. */
export const TRIGGER_INNER_DOMINO_COUNT = TRIGGER_DRAWING_INNER_SEVEN.length;

/** How many dominoes the circle at `circleIndex` has, counting the circle of 8 as index 0. */
const circleDominoCountAt = (settings: CircleLayoutSettings, circleIndex: number) =>
  8 + circleIndex * settings.dominoesAddedPerCircle;

/** How many dominoes each ruled circle has, innermost first, starting with the 8. */
export function circleDominoCounts(settings: CircleLayoutSettings): number[] {
  // The circle of 8, then each one `dominoesAddedPerCircle` bigger.
  const counts: number[] = [];
  for (let circleIndex = 0; circleIndex < settings.circleCount; circleIndex++) {
    counts.push(circleDominoCountAt(settings, circleIndex));
  }
  return counts;
}

/**
 * The circles of a layout, innermost first and without end: each step gives
 * one circle, or, for the domino trigger's first step, its seven and its circle
 * of 8 together. A circle depends only on the ones inside it, so the first n
 * steps are the same however many circles the field ends up with. That is what
 * lets `fittingCircleCount` stop as soon as a circle no longer fits.
 */
function* circlesOutward(settings: CircleLayoutSettings): Generator<CircleLayoutCircle[]> {
  let previousRadius: number | undefined;
  for (let circleIndex = 0; ; circleIndex++) {
    const step =
      circleIndex === 0 && settings.triggerMethod === "dominoTrigger"
        ? [triggerInnerSeven(settings), triggerCircleOfEight(settings)]
        : [ruledCircle(circleIndex + 1, circleDominoCountAt(settings, circleIndex), previousRadius, settings)];
    previousRadius = step[step.length - 1].radius;
    yield step;
  }
}

/** The furthest any of the circle's dominoes reaches from the center: one of its outer corners. */
function circleOuterReach(circle: CircleLayoutCircle, settings: CircleLayoutSettings): number {
  let outerReach = 0;
  for (const domino of circle.dominoes) {
    const outerFaceDistance = Math.hypot(domino.x, domino.y) + settings.dominoThickness / 2;
    outerReach = Math.max(outerReach, Math.hypot(outerFaceDistance, settings.dominoWidth / 2));
  }
  return outerReach;
}

/** The whole layout of a circle field. */
export function layoutCircleField(settings: CircleLayoutSettings): CircleLayout {
  const circles: CircleLayoutCircle[] = [];
  // Take one step per circle the settings ask for.
  const steps = circlesOutward(settings);
  for (let circleIndex = 0; circleIndex < settings.circleCount; circleIndex++) {
    circles.push(...steps.next().value!);
  }

  // Count the dominoes, and find the furthest reach, which is an outer corner
  // of the outermost circle.
  let outerReach = 0;
  let dominoCount = 0;
  for (const circle of circles) {
    dominoCount += circle.dominoes.length;
    outerReach = Math.max(outerReach, circleOuterReach(circle, settings));
  }
  return { circles, dominoCount, outerReach };
}

/**
 * Slack for comparing a reach with a radius that was itself worked out from the
 * same reach, so floating-point noise can't drop the outermost circle.
 */
const REACH_EPS = 1e-6;

/**
 * How many circles fit inside `radius`: the most whose outermost corners all
 * reach no further than it. Ignores `settings.circleCount`. Zero when not even
 * the circle of 8 fits.
 */
export function fittingCircleCount(settings: CircleLayoutSettings, radius: number): number {
  let fitting = 0;
  // Step outward until a circle reaches past the radius.
  for (const step of circlesOutward(settings)) {
    const outermost = step[step.length - 1];
    if (circleOuterReach(outermost, settings) > radius + REACH_EPS) return fitting;
    fitting++;
  }
  return fitting;
}

// ── Overlap checking ──

/**
 * How far two dominoes overlap, in mm, or a negative number for how far apart
 * they are; 0 means just touching. Uses the separating-axis test: two rectangles
 * are apart exactly when, along one of their four edge directions, their
 * shadows don't meet. The overlap is the smallest amount any shadow overlaps by.
 */
export function dominoOverlap(
  first: CircleLayoutDomino,
  second: CircleLayoutDomino,
  settings: Pick<CircleLayoutSettings, "dominoWidth" | "dominoThickness">,
): number {
  const halfThickness = settings.dominoThickness / 2;
  const halfWidth = settings.dominoWidth / 2;
  const betweenX = second.x - first.x;
  const betweenY = second.y - first.y;
  // Each domino's two edge directions: along its thickness, and along its face.
  const axes: Array<[number, number]> = [
    [first.directionX, first.directionY],
    [-first.directionY, first.directionX],
    [second.directionX, second.directionY],
    [-second.directionY, second.directionX],
  ];
  let smallestOverlap = Infinity;
  for (const [axisX, axisY] of axes) {
    // Half the length of each domino's shadow on this direction, and how far
    // apart their centers' shadows are.
    const firstReach =
      Math.abs(first.directionX * axisX + first.directionY * axisY) * halfThickness +
      Math.abs(-first.directionY * axisX + first.directionX * axisY) * halfWidth;
    const secondReach =
      Math.abs(second.directionX * axisX + second.directionY * axisY) * halfThickness +
      Math.abs(-second.directionY * axisX + second.directionX * axisY) * halfWidth;
    const centerDistance = Math.abs(betweenX * axisX + betweenY * axisY);
    smallestOverlap = Math.min(smallestOverlap, firstReach + secondReach - centerDistance);
  }
  return smallestOverlap;
}

/** A pair of overlapping dominoes, named by circle number and place. */
export interface DominoOverlap {
  first: { circleNumber: number; place: number };
  second: { circleNumber: number; place: number };
  overlap: number;
}

/**
 * Every pair of dominoes that overlap by more than `tolerance` mm. Only
 * dominoes in the same circle or in neighbouring circles are compared, since
 * circles further apart can't reach each other.
 */
export function findOverlaps(
  layout: CircleLayout,
  settings: Pick<CircleLayoutSettings, "dominoWidth" | "dominoThickness">,
  tolerance = 1e-3,
): DominoOverlap[] {
  const overlaps: DominoOverlap[] = [];
  // Each circle against itself and against the next one out.
  for (let circleIndex = 0; circleIndex < layout.circles.length; circleIndex++) {
    const circle = layout.circles[circleIndex];
    const nextCircle = layout.circles[circleIndex + 1];
    for (let place = 0; place < circle.dominoes.length; place++) {
      // The rest of this circle.
      for (let otherPlace = place + 1; otherPlace < circle.dominoes.length; otherPlace++) {
        const overlap = dominoOverlap(circle.dominoes[place], circle.dominoes[otherPlace], settings);
        if (overlap > tolerance) {
          overlaps.push({
            first: { circleNumber: circle.circleNumber, place },
            second: { circleNumber: circle.circleNumber, place: otherPlace },
            overlap,
          });
        }
      }
      // The whole of the next circle out.
      if (!nextCircle) continue;
      for (let otherPlace = 0; otherPlace < nextCircle.dominoes.length; otherPlace++) {
        const overlap = dominoOverlap(circle.dominoes[place], nextCircle.dominoes[otherPlace], settings);
        if (overlap > tolerance) {
          overlaps.push({
            first: { circleNumber: circle.circleNumber, place },
            second: { circleNumber: nextCircle.circleNumber, place: otherPlace },
            overlap,
          });
        }
      }
    }
  }
  return overlaps;
}
