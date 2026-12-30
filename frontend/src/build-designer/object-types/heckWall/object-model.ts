import { RiLayoutMasonryLine } from "@remixicon/react";

import type { Bounds, Position } from "../../../types";
import {
  DEFAULT_FORM_FACTOR_ID,
  FORM_FACTOR_IDS,
  getFormFactorSize,
  type FormFactorId,
} from "../../../form-factors/registry";
import { fromMm, roundDisplay, toMm, UNIT_OPTIONS, type LengthUnit } from "../../../utils/units";
import {
  readBoolean,
  readCount,
  readNumber,
  readOneOf,
  readPosition,
} from "../../build-model/file/readPropertyFields";
import { ORIENTATION } from "../../dominoes/object-model";
import type { CreationDrag, DDObjectBase, DDObjectTypeDefinition, DominoSurface } from "../base";
import HeckWallEditor from "./editor";
import HeckWallModeller from "./modeller";
import { heckWallPrintLayout } from "./printLayout";
import HeckWallCreationPreview from "./creationPreview";
import {
  dominoesInRow,
  firstIndexOfRow,
  heckWallPatternWidth,
  layoutHeckWall,
  rowAndPlaceOf,
  type HeckWallLayout,
  type HeckWallLayoutSettings,
} from "./layout";

/**
 * Level-1 element: a heck wall. A board leans back from vertical, and dominoes
 * lie flat against its face in a checkerboard, standing on a trigger board
 * along its bottom; pulling the trigger board away sends them all sliding
 * down. Where every domino goes on the face is `layout.ts`'s business; this
 * module is the element's stored properties, how the face sits in the world,
 * and its side of the element contract (object-types/base.ts).
 *
 * The wall always faces the bottom of the build plane and leans back toward
 * +Y. Its lengths are all measured along the face, the way a builder measures
 * the real board, not on the floor. On the build plane it covers its
 * **footprint**: from the front of the trigger board to the back of the
 * board's top edge, which is what `bounds()` reports and `position` is the
 * lower-left corner of.
 *
 * Every length is stored in mm, with one `displayUnit` the dialog shows them
 * all in.
 */
export interface HeckWallDDObject extends DDObjectBase {
  type: "heckWall";

  /** Which kind of domino the wall is made of; fixed once it is created, as for a field. */
  formFactor: FormFactorId;

  /** The lower-left corner of the wall's footprint on the build plane (mm). */
  position: Position;

  /** The board's width, across the face (mm). For several boards side by side, all of them. */
  boardWidth: number;
  /** The board's own height, up the face (mm). */
  boardHeight: number;
  /** From the floor to the board's bottom edge, measured up the face at the tilt (mm). */
  floorGap: number;
  /** The trigger board's height up the face, from the floor (mm). */
  triggerBoardHeight: number;
  /** How far the board leans back from vertical, in degrees. */
  tiltDegrees: number;
  /** How far each domino rests on each of the two below it (mm). */
  overlap: number;

  /**
   * When true, the wall holds as many rows, and as many dominoes a row, as fit
   * on the board, and the three counts below are ignored.
   */
  fitToBoard: boolean;
  /** Rows wanted when not fitting to the board. The layout caps it at what fits. */
  rowCount: number;
  /** Regular dominoes wanted in an odd row when not fitting to the board (layout.ts's N). Capped likewise. */
  regularDominoesPerOddRow: number;
  /** Option 2 when not fitting to the board: an end domino closing off every odd row. */
  oddRowEndSupport: boolean;

  /** The unit the dialog shows every length in. */
  displayUnit: LengthUnit;
}

/** How thick the board is, for drawing it (mm). */
export const WALL_BOARD_THICKNESS = 12;
/** How thick the trigger board is, for drawing it and for the footprint (mm). */
export const TRIGGER_BOARD_THICKNESS = 12;

/** The tilt is kept between standing upright and this far back. */
export const MAX_TILT_DEGREES = 45;

// A small wall that fits on a new build's plane, resting on the floor, on a
// 1x2 trigger board.
const DEFAULT_BOARD_WIDTH = toMm(24, "in");
const DEFAULT_BOARD_HEIGHT = toMm(24, "in");
const DEFAULT_FLOOR_GAP = 0;
const DEFAULT_TRIGGER_BOARD_HEIGHT = toMm(1.5, "in");
const DEFAULT_TILT_DEGREES = 13;
const DEFAULT_DISPLAY_UNIT: LengthUnit = "in";

/** The tilt kept between upright and MAX_TILT_DEGREES. */
export const clampedTiltDegrees = (tiltDegrees: number) =>
  Math.min(Math.max(tiltDegrees, 0), MAX_TILT_DEGREES);

/** The properties a new heck wall starts with, apart from its place and width. */
const heckWallDefaults = (formFactor: FormFactorId) => ({
  formFactor,
  boardHeight: DEFAULT_BOARD_HEIGHT,
  floorGap: DEFAULT_FLOOR_GAP,
  triggerBoardHeight: DEFAULT_TRIGGER_BOARD_HEIGHT,
  tiltDegrees: DEFAULT_TILT_DEGREES,
  // One domino thickness, so it suits whichever size it is made of.
  overlap: getFormFactorSize(formFactor).thickness,
  fitToBoard: true,
  rowCount: 0,
  regularDominoesPerOddRow: 0,
  oddRowEndSupport: true,
  displayUnit: DEFAULT_DISPLAY_UNIT,
});

/**
 * A heck wall still being created, given another domino size: the overlap
 * that size starts with. Only for the dialog that opens straight after one is
 * drawn; an existing wall's domino size can't change, since its colors belong
 * to the old size's inventory entries.
 */
export function heckWallWithFormFactor(wall: HeckWallDDObject, formFactor: FormFactorId): HeckWallDDObject {
  return { ...wall, formFactor, overlap: getFormFactorSize(formFactor).thickness };
}

// ── Lengths in the dialog ──

// The fewest decimal places a length is shown to, in any unit. Enough for a
// quarter inch to show exactly (a heck wall's gap and trigger board are
// measured that finely), while a width dragged out on the canvas doesn't show
// a long tail of digits. Units the build plane already shows more finely keep
// their own precision (roundDisplay).
const MIN_DISPLAY_DECIMALS = 2;

/**
 * A stored length in mm, in the wall's display unit, for the dialog. Rounded
 * for showing only: the stored value keeps whatever was typed or dragged.
 */
export function displayLength(wall: Pick<HeckWallDDObject, "displayUnit">, mm: number): number {
  return roundDisplay(fromMm(mm, wall.displayUnit), wall.displayUnit, MIN_DISPLAY_DECIMALS);
}

/** A length typed in the wall's display unit, in mm for storing. */
export function lengthFromDisplay(wall: Pick<HeckWallDDObject, "displayUnit">, displayValue: number): number {
  return toMm(displayValue, wall.displayUnit);
}

// ── The layout ──

/** The properties that decide where the dominoes go. */
type HeckWallLayoutFields = Pick<
  HeckWallDDObject,
  | "formFactor"
  | "boardWidth"
  | "boardHeight"
  | "floorGap"
  | "triggerBoardHeight"
  | "overlap"
  | "fitToBoard"
  | "rowCount"
  | "regularDominoesPerOddRow"
  | "oddRowEndSupport"
>;

/** What `layout.ts` needs, from the element's properties and its domino size. */
export function heckWallLayoutSettings(wall: HeckWallLayoutFields): HeckWallLayoutSettings {
  const size = getFormFactorSize(wall.formFactor);
  return {
    dominoLength: size.length,
    dominoWidth: size.width,
    overlap: wall.overlap,
    boardWidth: wall.boardWidth,
    boardHeight: wall.boardHeight,
    floorGap: wall.floorGap,
    triggerBoardHeight: wall.triggerBoardHeight,
    fitToBoard: wall.fitToBoard,
    rowCount: wall.rowCount,
    regularDominoesPerOddRow: wall.regularDominoesPerOddRow,
    oddRowEndSupport: wall.oddRowEndSupport,
  };
}

/**
 * The layout worked out once per version of the element. The store gives an
 * element a new object whenever it changes, so an object key can never hand
 * back a layout for old settings, and the WeakMap lets go of it with the
 * object. The modeller, the dialog and every naming member below read it.
 */
const layoutCache = new WeakMap<HeckWallDDObject, HeckWallLayout>();

export function heckWallLayout(wall: HeckWallDDObject): HeckWallLayout {
  const cached = layoutCache.get(wall);
  if (cached) return cached;
  const layout = layoutHeckWall(heckWallLayoutSettings(wall));
  layoutCache.set(wall, layout);
  return layout;
}

// ── How the face sits in the world ──
//
// A point on the face is (u, v): u across from the board's left edge, v up the
// face from the line where the face meets the floor. A point off the face
// adds w, out from the face toward the viewer (negative is behind it, into the
// board). With θ the tilt, the face's up direction is (0, sin θ, cos θ) and
// its outward direction (0, −cos θ, sin θ), so in world mm:
//
//   x = left + u
//   y = floorLineY + v sin θ − w cos θ
//   z = v cos θ + w sin θ

/** What turning face coordinates into the world needs. */
export interface HeckWallPlacement {
  /** The world x of the board's left edge. */
  left: number;
  /** The world y of the line where the face meets the floor. */
  floorLineY: number;
  sinTilt: number;
  cosTilt: number;
  /** How far up the face the board's top edge is: floor gap + board height. */
  faceTop: number;
}

/** Where the face sits, for a wall whose footprint's front edge is at `frontY`. */
function placementFrom(
  wall: Pick<HeckWallDDObject, "boardHeight" | "floorGap" | "tiltDegrees">,
  left: number,
  frontY: number,
): HeckWallPlacement {
  const tilt = (clampedTiltDegrees(wall.tiltDegrees) * Math.PI) / 180;
  const sinTilt = Math.sin(tilt);
  const cosTilt = Math.cos(tilt);
  return {
    left,
    // The footprint's front edge is the trigger board's bottom front edge,
    // which stands a trigger board's thickness out from the face.
    floorLineY: frontY + TRIGGER_BOARD_THICKNESS * cosTilt,
    sinTilt,
    cosTilt,
    faceTop: wall.floorGap + wall.boardHeight,
  };
}

export const heckWallPlacement = (wall: HeckWallDDObject): HeckWallPlacement =>
  placementFrom(wall, wall.position.x, wall.position.y);

/** A point given in face coordinates (u, v, and w out from the face), in world mm. */
export function faceToWorld(
  placement: HeckWallPlacement,
  u: number,
  v: number,
  w: number,
): [number, number, number] {
  return [
    placement.left + u,
    placement.floorLineY + v * placement.sinTilt - w * placement.cosTilt,
    v * placement.cosTilt + w * placement.sinTilt,
  ];
}

/**
 * How deep the footprint is, front to back: from the trigger board's front to
 * the back of the board's top edge.
 */
export function heckWallFootprintDepth(
  wall: Pick<HeckWallDDObject, "boardHeight" | "floorGap" | "tiltDegrees">,
): number {
  const placement = placementFrom(wall, 0, 0);
  // The back of the board's top edge is a board thickness behind the face, at
  // the face's top; the front is where placementFrom put it, at 0.
  const [, backY] = faceToWorld(placement, 0, placement.faceTop, -WALL_BOARD_THICKNESS);
  return backY;
}

/** The footprint on the build plane. */
const heckWallBounds = (wall: HeckWallDDObject): Bounds => ({
  x: wall.position.x,
  y: wall.position.y,
  width: wall.boardWidth,
  height: heckWallFootprintDepth(wall),
});

/** The face, as the surface the dominoes lie on: its lower-left is where the board's left edge meets the floor. */
function heckWallSurface(wall: HeckWallDDObject): DominoSurface {
  const placement = heckWallPlacement(wall);
  const [x, y, z] = faceToWorld(placement, 0, 0, 0);
  return {
    origin: { x, y, z },
    across: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: placement.sinTilt, z: placement.cosTilt },
    width: wall.boardWidth,
    height: placement.faceTop,
  };
}

// ── Making one by dragging ──

/**
 * The footprint a creation drag makes: as wide as the drag, with its front
 * edge at the press, and as deep as a default wall is. Kept on the build plane:
 * the width stops at the plane's edges, and a press too near the plane's top
 * for the depth moves the wall down to fit. The preview and the creation both
 * read this, so the two agree.
 */
export function drawnHeckWallFootprint(drag: CreationDrag, planeBounds: Bounds): Bounds {
  const depth = heckWallFootprintDepth(heckWallDefaults(DEFAULT_FORM_FACTOR_ID));
  const left = Math.max(Math.min(drag.start.x, drag.end.x), planeBounds.x);
  const right = Math.min(Math.max(drag.start.x, drag.end.x), planeBounds.x + planeBounds.width);
  const front = Math.max(
    Math.min(drag.start.y, planeBounds.y + planeBounds.height - depth),
    planeBounds.y,
  );
  return { x: left, y: front, width: Math.max(0, right - left), height: depth };
}

/** The narrowest board any pattern fits on: one regular domino with its end support. */
function narrowestBoardWidth(wall: Pick<HeckWallDDObject, "formFactor" | "overlap">): number {
  const size = getFormFactorSize(wall.formFactor);
  return heckWallPatternWidth(size.length, wall.overlap, 1, true);
}

// ── Naming the dominoes ──
//
// The dominoes are stored row by row from the bottom, left to right within a
// row: the order layoutHeckWall gives them in, which the modeller writes them
// in. A domino is named by its row and its place in the row, neither of which
// depends on the board's width or the tilt, so a domino keeps its color when
// the wall is widened or narrowed, or the pattern changes ending.

/**
 * A heck wall's cell id packs the row and the place into one number, for use
 * as a Map key. This packing is private to this module.
 */
const CELL_ID_PLACES_PER_ROW = 1_000_000;
const packHeckWallCellId = (row: number, place: number) => row * CELL_ID_PLACES_PER_ROW + place;

export const heckWallDefinition: DDObjectTypeDefinition<HeckWallDDObject> = {
  type: "heckWall",
  icon: RiLayoutMasonryLine,
  defaultName: "Heck Wall",
  create: (id) => ({
    id,
    type: "heckWall",
    name: "Heck Wall",
    ...heckWallDefaults(DEFAULT_FORM_FACTOR_ID),
    position: { x: 0, y: 0 },
    boardWidth: DEFAULT_BOARD_WIDTH,
  }),

  editor: HeckWallEditor,
  elementStorage: {
    typeVersion: "1.0",
    writePropertyFields: (wall) => ({
      formFactor: wall.formFactor,
      position: { x: wall.position.x, y: wall.position.y },
      boardWidth: wall.boardWidth,
      boardHeight: wall.boardHeight,
      floorGap: wall.floorGap,
      triggerBoardHeight: wall.triggerBoardHeight,
      tiltDegrees: wall.tiltDegrees,
      overlap: wall.overlap,
      fitToBoard: wall.fitToBoard,
      rowCount: wall.rowCount,
      regularDominoesPerOddRow: wall.regularDominoesPerOddRow,
      oddRowEndSupport: wall.oddRowEndSupport,
      displayUnit: wall.displayUnit,
    }),
    readPropertyFields: (propertyFields, { id, name }) => ({
      id,
      type: "heckWall",
      name,
      formFactor: readOneOf(propertyFields, "formFactor", FORM_FACTOR_IDS, id),
      position: readPosition(propertyFields, "position", id),
      boardWidth: readNumber(propertyFields, "boardWidth", id),
      boardHeight: readNumber(propertyFields, "boardHeight", id),
      floorGap: readNumber(propertyFields, "floorGap", id),
      triggerBoardHeight: readNumber(propertyFields, "triggerBoardHeight", id),
      tiltDegrees: readNumber(propertyFields, "tiltDegrees", id),
      overlap: readNumber(propertyFields, "overlap", id),
      fitToBoard: readBoolean(propertyFields, "fitToBoard", id),
      rowCount: readCount(propertyFields, "rowCount", id),
      regularDominoesPerOddRow: readCount(propertyFields, "regularDominoesPerOddRow", id),
      oddRowEndSupport: readBoolean(propertyFields, "oddRowEndSupport", id),
      displayUnit: readOneOf(propertyFields, "displayUnit", UNIT_OPTIONS, id),
    }),
  },
  modeller: HeckWallModeller,
  // Colored face-on: domino coloring works in the face's own coordinates, and
  // the camera turns to face the wall (see dominoSurface).
  dominoColorable: true,
  dominoFormFactor: (wall) => wall.formFactor,
  dominoOrientation: () => ORIENTATION.FLAT,
  dominoSurface: heckWallSurface,
  // The rows are staggered, so the nearest domino in the row above is closer
  // than the next one along the row; this keeps Left/Right in the row and
  // Up/Down in the column (which, staggered, is every other row).
  arrowKeysFollowAxes: true,

  // No dominoExpansion: the rows touch, so there is no room to grow into, and
  // leaving it out is what turns Expand off.
  //
  // No snapShapePoint, so the shape-select gestures draw freely rather than
  // snapping to the staggered rows.
  //
  // No dominoLayoutAnchor either: a picture laid over the wall is measured from
  // the face's lower-left corner. That corner moves when the board is widened
  // from its left, but a picture only lasts for one coloring session, and the
  // wall can't be resized during one (Resize Field is for elements whose
  // dominoes lie on the build plane).

  dominoCellId: (wall, flatIndex) => {
    const { row, place } = rowAndPlaceOf(heckWallLayout(wall), flatIndex);
    return packHeckWallCellId(row, place);
  },

  // One run per row, from the bottom, each starting at its leftmost domino and
  // going right along the "domino" dimension.
  dominoColorStorage: {
    dimensionNames: ["row", "domino"],
    readColorRuns: (wall, colorByCell, visit) => {
      const layout = heckWallLayout(wall);
      // One pair of arrays for the whole walk, refilled for every row.
      const dimensionsIndex = new Int32Array(2);
      const colors = new Uint32Array(Math.max(layout.dominoesPerOddRow, layout.dominoesPerEvenRow));
      for (let row = 0; row < layout.rowCount; row++) {
        const count = dominoesInRow(layout, row);
        for (let place = 0; place < count; place++) {
          colors[place] = colorByCell.get(packHeckWallCellId(row, place)) ?? 0;
        }
        dimensionsIndex[0] = row;
        dimensionsIndex[1] = 0;
        visit(dimensionsIndex, colors, count);
      }
    },
    writeColorRun: (_wall, colorByCell, dimensionsIndex, colors, count) => {
      const row = dimensionsIndex[0];
      const firstPlace = dimensionsIndex[1];
      for (let k = 0; k < count; k++) {
        const cellId = packHeckWallCellId(row, firstPlace + k);
        if (colors[k] === 0) colorByCell.delete(cellId);
        else colorByCell.set(cellId, colors[k]);
      }
    },
  },

  // Row up the face, column the place left to right (see base.ts's contract,
  // which wants rows counting up the way the user sees as up).
  dominoRowCol: (wall, flatIndex) => {
    const { row, place } = rowAndPlaceOf(heckWallLayout(wall), flatIndex);
    return { row, col: place };
  },
  // Anything off the wall is refused, so a pattern pasted near an edge is cut
  // off there, as on a field.
  dominoIndexAt: (wall, row, col) => {
    const layout = heckWallLayout(wall);
    if (row < 0 || row >= layout.rowCount) return undefined;
    if (col < 0 || col >= dominoesInRow(layout, row)) return undefined;
    return firstIndexOfRow(layout, row) + col;
  },

  // A heck wall is built from the bottom row up, so that is row 1 in its
  // plans.
  gridBuildPlan: {
    rowsCountUp: true,
    numberingExplanation:
      "Rows are counted from the bottom, row 1 standing on the trigger board, so the last line of " +
      "the grid is row 1. Each row's dominoes are counted from its left end; the rows are " +
      "staggered like bricks, so a column number is a place along its row rather than a straight " +
      "line up the wall.",
  },
  // Its rows are staggered like bricks, so its Layout is its own (printLayout.tsx).
  layoutPlan: () => heckWallPrintLayout(),

  // No layoutMarkings: each row stands on the one below it, so builders have
  // no use for lines measured across the board.

  bounds: heckWallBounds,

  // Only the east and west handles: the depth follows from the board's
  // height and tilt, which are set in the dialog.
  resizeHandles: () => ["e", "w"],

  createByDrag: {
    Preview: HeckWallCreationPreview,
    create: (drag, { formFactor, planeBounds }) => {
      const footprint = drawnHeckWallFootprint(drag, planeBounds);
      const defaults = heckWallDefaults(formFactor);
      // Too narrow for even one domino and its end support.
      if (footprint.width < narrowestBoardWidth(defaults)) return undefined;
      return {
        ...defaults,
        position: { x: footprint.x, y: footprint.y },
        boardWidth: footprint.width,
      };
    },
  },

  // A move (no handle) shifts the footprint. The east or west handle changes
  // the board's width; the west one moves its left edge too. A wall fitted to
  // its board takes more or fewer dominoes as it changes, and one with counts
  // given by hand is capped by the layout at what fits. A board too narrow for
  // any pattern is refused.
  setBounds: (wall, bounds, handle) => {
    if (!handle) return { position: { x: bounds.x, y: bounds.y } };
    if (bounds.width < narrowestBoardWidth(wall)) return undefined;
    return { position: { x: bounds.x, y: wall.position.y }, boardWidth: bounds.width };
  },
};
