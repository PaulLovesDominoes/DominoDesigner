import { RiStairsLine } from "@remixicon/react";

import type { Bounds, Position } from "../../../types";
import {
  DEFAULT_FORM_FACTOR_ID,
  FORM_FACTOR_IDS,
  getFormFactorSize,
  type FormFactorId,
} from "../../../form-factors/registry";
import { fromMm, roundDisplay, toMm, UNIT_OPTIONS, type LengthUnit } from "../../../utils/units";
import {
  readCount,
  readNumber,
  readOneOf,
  readPosition,
} from "../../build-model/file/readPropertyFields";
import type { CreationDrag, DDObjectBase, DDObjectTypeDefinition, DominoSurface } from "../base";
import FallWallEditor from "./editor";
import FallWallModeller from "./modeller";
import { gridLayout } from "../../build-plan/layout/grid/gridLayout";
import FallWallCreationPreview from "./creationPreview";
import {
  layoutFallWall,
  rowAndPlaceOf,
  wallFirstPlaces,
  wallFirstRows,
  type FallWallLayout,
  type FallWallLayoutSettings,
} from "./layout";

/**
 * Level-1 element: a fall wall, or a whole assembly of them. Each wall is a
 * narrow staircase with a row of dominoes standing at the back of every tread
 * and one more on the floor; they fall from the top, each row toppling the one
 * below. Where every domino goes, and the walls' shape, is `layout.ts`'s
 * business; this module is the element's stored properties, where it sits on
 * the build plane, and its side of the element contract (object-types/base.ts).
 *
 * One element is `wallsWide` walls side by side and `wallsHigh` stacked, with
 * one continuous row of dominoes across all of them. The walls face the bottom
 * of the build plane and climb toward +Y.
 *
 * `position` is the **walls' origin** (layout.ts): where the front of the bottom
 * walls' first riser meets the floor, at their left end. That is not the
 * corner of `bounds()`, which also takes in the floor row standing in front of
 * the first riser and any dominoes hanging past the end walls; keeping the
 * walls' own corner means changing the dominoes doesn't move the walls.
 *
 * Every length is stored in mm, with one `displayUnit` the dialog shows them
 * all in.
 */
export interface FallWallDDObject extends DDObjectBase {
  type: "fallWall";

  /** Which kind of domino the wall is made of; fixed once it is created, as for a field. */
  formFactor: FormFactorId;

  /** The walls' origin on the build plane (mm): see above. */
  position: Position;

  /** Walls side by side. */
  wallsWide: number;
  /** Walls stacked one on another. */
  wallsHigh: number;
  /** One wall's width across (mm). */
  wallWidth: number;
  /** Stairs on one wall, its landing included. */
  stairs: number;
  /** Each riser's height (mm). */
  rise: number;
  /** Each tread's depth, front to back (mm). */
  tread: number;
  /** The landing's depth, front to back (mm). */
  landingDepth: number;
  /** How many dominoes one wall holds across, which may be fractional. */
  dominoesPerWall: number;

  /** The unit the dialog shows every length in. */
  displayUnit: LengthUnit;
}

// ── Defaults ──
//
// A pro fall wall as builders make them. Another domino size keeps the same
// wall width and number of stairs, and scales the rest to its own dominoes, so
// each row still covers the same share of the one behind it.

const DEFAULT_WALL_WIDTH = toMm(24, "in");
const DEFAULT_STAIRS = 24;
const PRO_RISE = toMm(1, "in");
const PRO_TREAD = toMm(0.5, "in");
const PRO_LANDING_DEPTH = toMm(4, "in");
/**
 * Pro dominoes a wall holds across: a little under what fits shoulder to
 * shoulder, leaving the slack builders count on, and enough that three walls
 * side by side squeeze in one more than three times one wall's.
 */
const PRO_DOMINOES_PER_WALL = 76 / 3;
const DEFAULT_DISPLAY_UNIT: LengthUnit = "in";

/** The properties a new fall wall starts with, apart from its place and how many walls wide. */
function fallWallDefaults(formFactor: FormFactorId) {
  const pro = getFormFactorSize(DEFAULT_FORM_FACTOR_ID);
  const size = getFormFactorSize(formFactor);
  return {
    formFactor,
    wallsHigh: 1,
    wallWidth: DEFAULT_WALL_WIDTH,
    stairs: DEFAULT_STAIRS,
    // Risers and the landing scale with the dominoes' length, treads with
    // their thickness.
    rise: (PRO_RISE * size.length) / pro.length,
    tread: (PRO_TREAD * size.thickness) / pro.thickness,
    landingDepth: (PRO_LANDING_DEPTH * size.length) / pro.length,
    // The same share of slack between dominoes as pro's.
    dominoesPerWall: (PRO_DOMINOES_PER_WALL * pro.width) / size.width,
    displayUnit: DEFAULT_DISPLAY_UNIT,
  };
}

/**
 * A fall wall still being created, given another domino size: the stairs and
 * spacing that size starts with. Only for the dialog that opens straight after
 * one is drawn; an existing wall's domino size can't change, since its colors
 * belong to the old size's inventory entries.
 */
export function fallWallWithFormFactor(wall: FallWallDDObject, formFactor: FormFactorId): FallWallDDObject {
  return {
    ...wall,
    ...fallWallDefaults(formFactor),
    wallsHigh: wall.wallsHigh,
    wallWidth: wall.wallWidth,
    displayUnit: wall.displayUnit,
  };
}

// ── Lengths in the dialog ──

// The fewest decimal places a length is shown to, in any unit: enough for a
// quarter inch to show exactly, the finest stairs are measured to.
const MIN_DISPLAY_DECIMALS = 2;

/**
 * A stored length in mm, in the wall's display unit, for the dialog. Rounded
 * for showing only: the stored value keeps whatever was typed or dragged.
 */
export function displayLength(wall: Pick<FallWallDDObject, "displayUnit">, mm: number): number {
  return roundDisplay(fromMm(mm, wall.displayUnit), wall.displayUnit, MIN_DISPLAY_DECIMALS);
}

/** A length typed in the wall's display unit, in mm for storing. */
export function lengthFromDisplay(wall: Pick<FallWallDDObject, "displayUnit">, displayValue: number): number {
  return toMm(displayValue, wall.displayUnit);
}

// ── The layout ──

/** The properties that decide where the dominoes go and the walls' shape. */
type FallWallLayoutFields = Pick<
  FallWallDDObject,
  | "formFactor"
  | "wallsWide"
  | "wallsHigh"
  | "wallWidth"
  | "stairs"
  | "rise"
  | "tread"
  | "landingDepth"
  | "dominoesPerWall"
>;

/** What `layout.ts` needs, from the element's properties and its domino size. */
export function fallWallLayoutSettings(wall: FallWallLayoutFields): FallWallLayoutSettings {
  const size = getFormFactorSize(wall.formFactor);
  return {
    dominoLength: size.length,
    dominoWidth: size.width,
    dominoThickness: size.thickness,
    wallsWide: wall.wallsWide,
    wallsHigh: wall.wallsHigh,
    wallWidth: wall.wallWidth,
    stairs: wall.stairs,
    rise: wall.rise,
    tread: wall.tread,
    landingDepth: wall.landingDepth,
    dominoesPerWall: wall.dominoesPerWall,
  };
}

/**
 * The layout worked out once per version of the element. The store gives an
 * element a new object whenever it changes, so an object key can never hand
 * back a layout for old settings, and the WeakMap lets go of it with the
 * object. The modeller, the dialog and every member below read it.
 */
const layoutCache = new WeakMap<FallWallLayoutFields, FallWallLayout>();

export function fallWallLayout(wall: FallWallLayoutFields): FallWallLayout {
  const cached = layoutCache.get(wall);
  if (cached) return cached;
  const layout = layoutFallWall(fallWallLayoutSettings(wall));
  layoutCache.set(wall, layout);
  return layout;
}

// ── Where it sits on the build plane ──

/** The footprint on the build plane: from the front of the floor row to the back of the topmost walls. */
export function fallWallBounds(wall: FallWallDDObject): Bounds {
  const layout = fallWallLayout(wall);
  return {
    x: wall.position.x + layout.footprintMinX,
    y: wall.position.y + layout.footprintMinY,
    width: layout.footprintMaxX - layout.footprintMinX,
    height: layout.footprintMaxY - layout.footprintMinY,
  };
}

/** The walls' origin that puts the footprint's lower-left corner at (x, y). */
function positionForFootprintCorner(layout: FallWallLayout, x: number, y: number): Position {
  return { x: x - layout.footprintMinX, y: y - layout.footprintMinY };
}

/**
 * The plane domino coloring looks straight at: upright, across the front of
 * the floor row, as an audience sees the walls. Its lower-left corner is on the
 * floor at the leftmost domino's left edge; it runs across to the right and up,
 * so the way out of it is toward the front of the build plane, and it is as
 * tall as the top row's dominoes reach.
 */
function fallWallColoringPlane(wall: FallWallDDObject): DominoSurface {
  const layout = fallWallLayout(wall);
  return {
    origin: {
      x: wall.position.x + layout.dominoesLeft,
      y: wall.position.y + layout.footprintMinY,
      z: 0,
    },
    across: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 0, z: 1 },
    width: layout.dominoesRight - layout.dominoesLeft,
    height: layout.dominoesTop,
  };
}

/**
 * The plane a click on the walls lands on (`pickPlane` in base.ts): the slope
 * from the front of the floor row, on the floor, up to the top of the top
 * row's dominoes at the back of the top walls. It lies over everything seen
 * from the front, which the upright coloring plane does not: the upper walls
 * stand behind it.
 */
function fallWallPickPlane(wall: FallWallDDObject): DominoSurface {
  const layout = fallWallLayout(wall);
  const depth = layout.footprintMaxY - layout.footprintMinY;
  const slopeLength = Math.hypot(depth, layout.dominoesTop);
  return {
    origin: {
      x: wall.position.x + layout.dominoesLeft,
      y: wall.position.y + layout.footprintMinY,
      z: 0,
    },
    across: { x: 1, y: 0, z: 0 },
    // Up the slope: back across the footprint and up to the top, as a unit vector.
    up: { x: 0, y: depth / slopeLength, z: layout.dominoesTop / slopeLength },
    width: layout.dominoesRight - layout.dominoesLeft,
    height: slopeLength,
  };
}

// ── Making one by dragging ──

/**
 * The fall wall a creation drag makes: as many walls wide as the drag's width
 * rounds to, at least one, starting at the press and going the way the drag
 * went; its front edge at the press. Kept on the build plane: it is moved back
 * on if it would hang off, and has walls taken off if the plane is too narrow.
 * Undefined when not even one wall fits. The preview and the creation both
 * read this, so the two agree.
 */
export function drawnFallWall(
  drag: CreationDrag,
  planeBounds: Bounds,
  formFactor: FormFactorId,
): Partial<FallWallDDObject> | undefined {
  const defaults = fallWallDefaults(formFactor);
  const dragWidth = Math.abs(drag.end.x - drag.start.x);
  // At least one wall, from the drag's width.
  let wallsWide = Math.max(1, Math.round(dragWidth / defaults.wallWidth));
  let layout = fallWallLayout({ ...defaults, wallsWide });
  // Fewer walls until they fit across the plane.
  while (wallsWide > 1 && layout.footprintMaxX - layout.footprintMinX > planeBounds.width) {
    wallsWide--;
    layout = fallWallLayout({ ...defaults, wallsWide });
  }
  const width = layout.footprintMaxX - layout.footprintMinX;
  const depth = layout.footprintMaxY - layout.footprintMinY;
  if (width > planeBounds.width || depth > planeBounds.height) return undefined;

  // The footprint starts at the press and runs the way the drag went, then is
  // moved back onto the plane wherever it hangs off.
  const planeRight = planeBounds.x + planeBounds.width;
  const planeTop = planeBounds.y + planeBounds.height;
  const leftFromDrag = drag.end.x >= drag.start.x ? drag.start.x : drag.start.x - width;
  const left = Math.min(Math.max(leftFromDrag, planeBounds.x), planeRight - width);
  const front = Math.min(Math.max(drag.start.y, planeBounds.y), planeTop - depth);
  return {
    ...defaults,
    wallsWide,
    position: positionForFootprintCorner(layout, left, front),
  };
}

// ── Naming the dominoes ──
//
// The dominoes are stored row by row from the bottom, left to right within a
// row. A domino is named by its row and its place in the row, neither of which
// depends on the walls' measurements, so a domino keeps its color when the
// stairs or the spacing change.

/**
 * A fall wall's cell id packs the row and the place into one number, for use
 * as a Map key. This packing is private to this module.
 */
const CELL_ID_PLACES_PER_ROW = 1_000_000;
const packFallWallCellId = (row: number, place: number) => row * CELL_ID_PLACES_PER_ROW + place;

export const fallWallDefinition: DDObjectTypeDefinition<FallWallDDObject> = {
  type: "fallWall",
  icon: RiStairsLine,
  defaultName: "Fall Wall",
  create: (id) => ({
    id,
    type: "fallWall",
    name: "Fall Wall",
    ...fallWallDefaults(DEFAULT_FORM_FACTOR_ID),
    position: { x: 0, y: 0 },
    wallsWide: 1,
  }),

  editor: FallWallEditor,
  elementStorage: {
    typeVersion: "1.0",
    writePropertyFields: (wall) => ({
      formFactor: wall.formFactor,
      position: { x: wall.position.x, y: wall.position.y },
      wallsWide: wall.wallsWide,
      wallsHigh: wall.wallsHigh,
      wallWidth: wall.wallWidth,
      stairs: wall.stairs,
      rise: wall.rise,
      tread: wall.tread,
      landingDepth: wall.landingDepth,
      dominoesPerWall: wall.dominoesPerWall,
      displayUnit: wall.displayUnit,
    }),
    readPropertyFields: (propertyFields, { id, name }) => ({
      id,
      type: "fallWall",
      name,
      formFactor: readOneOf(propertyFields, "formFactor", FORM_FACTOR_IDS, id),
      position: readPosition(propertyFields, "position", id),
      wallsWide: readCount(propertyFields, "wallsWide", id),
      wallsHigh: readCount(propertyFields, "wallsHigh", id),
      wallWidth: readNumber(propertyFields, "wallWidth", id),
      stairs: readCount(propertyFields, "stairs", id),
      rise: readNumber(propertyFields, "rise", id),
      tread: readNumber(propertyFields, "tread", id),
      landingDepth: readNumber(propertyFields, "landingDepth", id),
      dominoesPerWall: readNumber(propertyFields, "dominoesPerWall", id),
      displayUnit: readOneOf(propertyFields, "displayUnit", UNIT_OPTIONS, id),
    }),
  },
  modeller: FallWallModeller,
  dominoFormFactor: (wall) => wall.formFactor,
  // Standing, the default orientation: laid out on the build plane, raised
  // onto the stairs through each domino's height off it.
  dominoColoringPlane: fallWallColoringPlane,
  pickPlane: fallWallPickPlane,
  // The rows and places line up across the front of the walls.
  arrowKeysFollowAxes: true,

  // Colored face-on from the front, on the part of each domino an audience
  // sees (dominoes/visibleFaces.ts): the top of each row, above the row in
  // front, and the whole of the floor row.
  dominoColorable: true,

  // No dominoExpansion: the dominoes stand shoulder to shoulder, so there is
  // no room to grow into, and leaving it out is what turns Expand off.
  //
  // No dominoLayoutAnchor: a picture laid over the walls is measured from the
  // coloring plane's lower-left corner, at the leftmost domino. Widening the
  // walls moves that corner, but a picture only lasts for one coloring session,
  // and the walls can't be widened during one.

  // Half a pitch across and half a rise up, measured on the coloring plane
  // (see snapShapePoint's contract in base.ts), so the lattice holds a point on
  // every domino's center and one between every two, and a point on every
  // seen face's middle and one on every row's top. The floor row's face is
  // taller than the rest, so its middle falls between lattice points.
  snapShapePoint: (wall, x, y) => {
    const layout = fallWallLayout(wall);
    const size = getFormFactorSize(wall.formFactor);
    // The plane's corner is at the leftmost domino's left edge.
    const firstCenterX = size.width / 2;
    const stepX = layout.pitch / 2;
    // Row r's top is at r × rise + domino length up the plane.
    const firstTop = size.length;
    const stepY = layout.rise / 2;
    return {
      x: firstCenterX + Math.round((x - firstCenterX) / stepX) * stepX,
      y: firstTop + Math.round((y - firstTop) / stepY) * stepY,
    };
  },

  dominoCellId: (wall, flatIndex) => {
    const { row, place } = rowAndPlaceOf(fallWallLayout(wall), flatIndex);
    return packFallWallCellId(row, place);
  },

  // One run per row, from the bottom, each starting at its leftmost domino and
  // going right along the "domino" dimension.
  dominoColorStorage: {
    dimensionNames: ["row", "domino"],
    readColorRuns: (wall, colorByCell, visit) => {
      const layout = fallWallLayout(wall);
      // One pair of arrays for the whole walk, refilled for every row.
      const dimensionsIndex = new Int32Array(2);
      const colors = new Uint32Array(layout.dominoesPerRow);
      for (let row = 0; row < layout.rowCount; row++) {
        // Each domino in the row, left to right.
        for (let place = 0; place < layout.dominoesPerRow; place++) {
          colors[place] = colorByCell.get(packFallWallCellId(row, place)) ?? 0;
        }
        dimensionsIndex[0] = row;
        dimensionsIndex[1] = 0;
        visit(dimensionsIndex, colors, layout.dominoesPerRow);
      }
    },
    writeColorRun: (_wall, colorByCell, dimensionsIndex, colors, count) => {
      const row = dimensionsIndex[0];
      const firstPlace = dimensionsIndex[1];
      // Each color in the run, along the row.
      for (let k = 0; k < count; k++) {
        const cellId = packFallWallCellId(row, firstPlace + k);
        if (colors[k] === 0) colorByCell.delete(cellId);
        else colorByCell.set(cellId, colors[k]);
      }
    },
  },

  // Row up the stairs from the floor, column the place left to right (see
  // base.ts's contract, which wants rows counting up the way the user sees as
  // up).
  dominoRowCol: (wall, flatIndex) => {
    const { row, place } = rowAndPlaceOf(fallWallLayout(wall), flatIndex);
    return { row, col: place };
  },
  // Anything off the walls is refused, so a pattern pasted near an edge is cut
  // off there, as on a field.
  dominoIndexAt: (wall, row, col) => {
    const layout = fallWallLayout(wall);
    if (row < 0 || row >= layout.rowCount) return undefined;
    if (col < 0 || col >= layout.dominoesPerRow) return undefined;
    return row * layout.dominoesPerRow + col;
  },

  // A fall wall is built from the top row down, so the top row is row 1 in its
  // plans, as on a field. Each wall of the assembly is a section, so the plans
  // divide at the joins between walls: its Layout is the grid, divided there.
  gridBuildPlan: {
    rowsCountUp: false,
    numberingExplanation:
      "Rows are counted from the top, row 1 standing on the topmost landing, because a fall wall " +
      "is built from the top down; the last row of the grid is the one on the floor. Each row's " +
      "dominoes are counted from its left end.",
    sections: (wall) => {
      const layout = fallWallLayout(wall);
      return {
        name: "wall",
        namePlural: "walls",
        firstRows: wallFirstRows(layout),
        firstColumns: wallFirstPlaces(layout, wall.wallWidth),
      };
    },
  },
  layoutPlan: () => gridLayout("joins"),

  bounds: fallWallBounds,

  // Only the east and west handles, which add and take away whole walls: the
  // depth follows from the stairs, which are set in the dialog.
  resizeHandles: () => ["e", "w"],

  createByDrag: {
    Preview: FallWallCreationPreview,
    create: (drag, { formFactor, planeBounds }) => drawnFallWall(drag, planeBounds, formFactor),
  },

  // A move (no handle) shifts the whole assembly. The east or west handle
  // changes how many walls wide it is, to the nearest whole wall: the east
  // handle keeps the left end where it is, the west handle the right end.
  setBounds: (wall, bounds, handle) => {
    const layout = fallWallLayout(wall);
    if (!handle) return { position: positionForFootprintCorner(layout, bounds.x, bounds.y) };
    if (wall.wallWidth <= 0) return undefined;
    const wallsWide = Math.max(1, Math.round(bounds.width / wall.wallWidth));
    if (handle === "e") return { wallsWide };
    const wallsRight = wall.position.x + layout.wallsWide * wall.wallWidth;
    return {
      wallsWide,
      position: { x: wallsRight - wallsWide * wall.wallWidth, y: wall.position.y },
    };
  },
};
