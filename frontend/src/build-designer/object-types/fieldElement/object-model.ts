import { RiGridFill } from "@remixicon/react";

import type { Bounds, Position } from "../../../types";
import type { DominoSize } from "../../../form-factors/base";
import {
  DEFAULT_FORM_FACTOR_ID,
  FORM_FACTOR_IDS,
  getFormFactor,
  getFormFactorSize,
  type FormFactorId,
} from "../../../form-factors/registry";
import {
  readCount,
  readNumber,
  readOneOf,
  readPosition,
  readWholeNumber,
} from "../../build-model/file/readPropertyFields";
import type { DDObjectBase, DDObjectCreationContext, DDObjectTypeDefinition } from "../base";
import { rectangleDrag } from "../creationDrag";
import FieldElementEditor from "./editor";
import FieldElementModeller from "./modeller";

/**
 * Level-1 element: a rectangular field of dominoes placed on the build plane.
 * The only child type available in this version.
 *
 * A field is describable two ways — by its physical size, or by how many
 * dominoes it holds. The properties editor drives the counts (rows /
 * dominoesPerRow) and the spacings, and normalizeSize() derives the physical
 * size that holds them exactly. A physical size is named directly only at
 * creation (a drawn region) or by dragging the selection handles, and both of
 * those turn it back into counts — fitCountsThenSize and setBounds below.
 *
 * The **boundary rectangle and the domino grid are deliberately decoupled**.
 * position/width/height is just the rectangle the user drags; the dominoes are
 * pinned to anchorX/anchorY (see below), so a resize from any edge adds or
 * removes rows and columns without moving a domino that already exists. The
 * price is that after a handle-drag the boundary can sit a sub-pitch gap away
 * from the outermost dominoes — that gap is the room the next row/column will
 * appear in, and is intentional. See setBounds and normalizeField below.
 *
 * The dominoes themselves live in the dominoes store, keyed by this DDObject's
 * id, and are regenerated from these parameters by the modeller.
 */
export interface FieldElementDDObject extends DDObjectBase {
  type: "fieldElement";

  /**
   * Which kind of domino the field is made of — every domino in it is the same
   * kind. Its measurements set the field's pitch, so the layout maths below
   * reads them through `fieldDominoSize` rather than assuming any one size.
   */
  formFactor: FormFactorId;

  /** number of domino rows in the field */
  rows: number;

  /** number of dominoes per row */
  dominoesPerRow: number;
  
  /** millimeters of clear space between adjacent rows */
  rowSpacing: number;

  /** millimeters of clear space between adjacent dominoes within a row */
  dominoSpacing: number;

  /** Physical extent along X and Y, in millimetres, the size of the blue box selection overlay.
   * Always the actual, displayed, full size of the field. 
   */
  width: number;
  height: number;

  /**
   * X-Y position of the field's lower-left corner, measured from the bottom
   * left of the build plane. Note: y correlates to the -Z position in three.js.
   * 
   * Always the true lower left of the full field dimensions. May not be aligned on a domino
   * if dragging either of the lower-left boundaries. 
   * 
   * This is the boundary rectangle used by bounds() and the selection
   * overlay — however, domino placement is anchored to anchorX/anchorY below, not to
   * this, which is what lets a resize move this freely without ever moving
   * an existing domino.
   */
  position: Position;

  /**
   * Absolute build-plane mm position of the field's original creation
   * corner. Set once (create()/fieldFromRectangle()) and shifted only by an
   * actual translation of the whole field — a move — never by a resize. layoutField
   * (modeller.tsx) anchors every domino here (offset by originRow/originDomino
   * and the domino's current row and place in its row), which is why growing or shrinking from any
   * edge never moves a domino that already existed.
   */
  anchorX: number;
  anchorY: number;

  /**
   * How many rows, and how many dominoes in each row, sit before the field's
   * original first row and first domino. As an example, if the box grows down
   * by two rows, then originRow = 2, meaning go up two rows to find the
   * original row 0 when the field was created. Likewise originDomino counts
   * the dominoes added to the left of the original first domino.
   * 
   * This provides stable IDs for color memory, so that resizing can happen and
   * the colors don't shift around visually.
   */
  originRow: number;
  originDomino: number;
}

// ── Geometry ──
//
// These live here, rather than in a module of their own, so the per-type folder
// keeps its object-model/editor/modeller shape and create() can normalise
// directly. Note that modeller.tsx imports them as values while this module
// imports the modeller as a value: a cycle that is benign only because nothing
// reads across it during module initialisation. Never call these at module
// scope.

/** The measurements of a field's dominoes, from its form factor. */
export const fieldDominoSize = (field: Pick<FieldElementDDObject, "formFactor">): DominoSize =>
  getFormFactorSize(field.formFactor);

/**
 * A row runs along +X and topples along it, so each domino presents its thin
 * edge down the row and its broad face across it — hence `thickness` sets the
 * pitch within a row and `width` sets it between rows.
 */
export const pitchX = (size: DominoSize, dominoSpacing: number) =>
  size.thickness + dominoSpacing;

export const pitchY = (size: DominoSize, rowSpacing: number) => size.width + rowSpacing;

/** The fields that say where a field's grid sits, independent of its box. */
type GridAnchored = Pick<
  FieldElementDDObject,
  | "formFactor"
  | "anchorX"
  | "anchorY"
  | "originRow"
  | "originDomino"
  | "rowSpacing"
  | "dominoSpacing"
>;

/**
 * World mm of the grid's origin corner — where column 0's outer edge sits.
 *
 * `anchor - origin * pitch`, since originDomino/originRow count how many dominoes
 * and rows now sit *before* the anchor after a west/south handle-drag. This is
 * the single definition of where the grid is: normalizeField re-hugs the
 * boundary box to it, layoutField places every domino from it, and
 * snapShapePoint quantises onto it. Do not hand-copy the expression a fourth
 * time — the three agreeing is what keeps a resize from moving existing
 * dominoes.
 */
export const gridOriginWorld = (field: GridAnchored) => {
  const size = fieldDominoSize(field);
  return {
    x: field.anchorX - field.originDomino * pitchX(size, field.dominoSpacing),
    y: field.anchorY - field.originRow * pitchY(size, field.rowSpacing),
  };
};

/**
 * Parent-relative mm of the row-0 / col-0 domino's *center* — the grid's phase
 * in the space DominoData.positions and shape-select's ShapePoint both live in.
 *
 * The half-extents turn the origin corner into the first domino's middle, and
 * subtracting `position` converts the world offset into the parent-relative
 * space DominoModeller's group expects.
 */
export const gridBaseLocal = (
  field: GridAnchored & Pick<FieldElementDDObject, "position">,
) => {
  const origin = gridOriginWorld(field);
  const size = fieldDominoSize(field);
  return {
    x: origin.x + size.thickness / 2 - field.position.x,
    y: origin.y + size.width / 2 - field.position.y,
  };
};

/**
 * Float-noise tolerance for the counting maths below, in mm. Every span here
 * is recomputed from values themselves derived from a pitch multiple, so a
 * boundary that should land exactly on one can arrive as a ~1e-10mm residue,
 * and floor/ceil have zero tolerance for that. Far below anything a pointer
 * drag could land on legitimately, so it only ever absorbs that noise, never
 * a real edit. It is applied when counting dominoes *into* a span, and
 * deliberately not when counting them back *out* of one — see signedFitCount.
 */
const GEOMETRY_EPS = 1e-6;

/**
 * How many complete dominoes fit in `span` — the last one has no trailing gap.
 * The epsilon is *added* so that a span of exactly `requiredSpan(n)` yields
 * `n` rather than `n - 1`; the two are inverses and must round-trip, since
 * fitCountsThenSize feeds one straight into the other.
 */
const fitCount = (span: number, pitch: number, spacing: number) =>
  Math.max(0, Math.floor((span + spacing + GEOMETRY_EPS) / pitch));

/** The exact span `n` dominoes occupy. Inverse of fitCount. */
const requiredSpan = (n: number, pitch: number, spacing: number) =>
  n > 0 ? n * pitch - spacing : 0;

/**
 * Signed sibling of fitCount, used by setBounds to count the dominoes between
 * one edge of the boundary rectangle and the anchor. Positive `span` is room
 * available (how many whole dominoes fit in it), negative `span` is
 * encroachment past the anchor (how many must be dropped, returned negative).
 *
 * **The `spacing` argument differs by edge**, which is why it is a parameter
 * rather than baked in. Measuring from the anchor *outwards* to the far edge
 * (right/top), the last domino needs only its own body and no trailing gap, so
 * the caller passes the real spacing — the `+ spacing` term is exactly that
 * missing trailing gap. Measuring from the near edge (left/bottom) *in* to the
 * anchor, every domino counted needs its body **and** the gap separating it
 * from its neighbour towards the anchor, so the caller passes `0` and a full
 * pitch of room is required per domino.
 *
 * The positive (more dominoes than anchor) branch is exactly fitCount, deliberately: a field dragged to a
 * given size must end up with the same counts as a field *created* at that
 * size, and delegating rather than restating the arithmetic is what guarantees
 * it. Only the shrink branch is new here.
 *
 * **That shrink branch does not apply GEOMETRY_EPS**, unlike everything else in
 * this file. A positive span is derived from pitch multiples (an edge previously
 * snapped to the grid), so it has to tolerate arriving a hair short of a whole
 * pitch or a row flickers at the boundary — that tolerance is what fixed the
 * flashing seen when dragging the bottom/left edges. A shrink span is a raw
 * pointer delta with no such derivation, and a boundary that has cut into a
 * domino's body should drop it immediately rather than render a line through
 * it. The exact branch does leave a ~1e-13mm window in which float residue
 * reads as encroachment; reaching it needs the far edge to land on the anchor
 * to within that distance, which pointer input cannot do. Considered and left
 * exact rather than overlooked.
 */
const signedFitCount = (span: number, pitch: number, spacing: number) =>
  span >= 0
    ? fitCount(span, pitch, spacing)
    : -Math.max(0, Math.ceil((-span) / pitch));

/**
 * A field's cell id packs its dimensions index — the row and the domino within
 * the row, both counted from the anchor — into one number for use as a Map key.
 * Both values go negative once the left or bottom edge is grown outward past
 * the anchor (the rows and dominoes added there sit before it), so CELL_ID_BIAS
 * is added to keep each one positive before they are combined.
 * This packing is the field's private business: nothing outside this module
 * ever unpacks a cell id.
 */
const CELL_ID_BIAS = 1_000_000;
const CELL_ID_MULT = 2 * CELL_ID_BIAS + 1;

/**
 * The one place a field's cell id is computed, from its anchor-relative row and
 * domino. dominoCellId and the color-storage functions below all go through
 * this, so the cell ids color memory holds and the ones a load writes can never
 * disagree.
 */
const packFieldCellId = (row: number, domino: number) =>
  (row + CELL_ID_BIAS) * CELL_ID_MULT + (domino + CELL_ID_BIAS);

/**
 * A field's dominoes are laid out row-major from the grid origin — see
 * layoutField in modeller.tsx, which writes them in exactly this order. The one
 * place that decode lives, shared by the dominoRowCol hook and dominoCellId so
 * the two cannot drift apart.
 *
 * Row 0 is the *bottom* row: layoutField places it lowest and steps +Y upward,
 * and the camera looks straight down, so on screen a larger `row` is higher.
 * That's what satisfies dominoRowCol's "row increases toward what the user sees
 * as up" contract, and it makes the visual upper-left corner (max row, min col)
 * rather than (0, 0).
 */
const rowColOf = (field: FieldElementDDObject, flatIndex: number) => ({
  row: Math.floor(flatIndex / field.dominoesPerRow),
  col: flatIndex % field.dominoesPerRow,
});

/**
 * The form factor and spacings a new field starts with, whether it comes from
 * create() or is drawn on the build plane. The spacings are the form factor's
 * own defaults, since a gap that suits a pro domino is far too wide for a mini.
 */
const fieldDefaults = (formFactor: FormFactorId) => {
  const { defaultSpacing } = getFormFactor(formFactor);
  return {
    formFactor,
    rowSpacing: defaultSpacing.row,
    dominoSpacing: defaultSpacing.domino,
  };
};

/** The size↔counts fields the normalisation below is expressed over. */
type FieldSize = Pick<
  FieldElementDDObject,
  | "formFactor"
  | "width"
  | "height"
  | "rows"
  | "dominoesPerRow"
  | "rowSpacing"
  | "dominoSpacing"
>;

/**
 * Derive the physical size that holds the current rows & dominoesPerRow
 * exactly. Every change made through the field properties editor runs through
 * this.
 *
 * It owns the size only, never the corner: re-deriving `position` needs the
 * anchor, which this generic FieldSize shape does not carry. normalizeField
 * below is the wrapper that has the whole field in hand and does both.
 */
function normalizeSize<T extends FieldSize>(field: T): T {
  const size = fieldDominoSize(field);
  const px = pitchX(size, field.dominoSpacing);
  const py = pitchY(size, field.rowSpacing);

  return {
    ...field,
    width: requiredSpan(field.dominoesPerRow, px, field.dominoSpacing),
    height: requiredSpan(field.rows, py, field.rowSpacing),
  };
}

/**
 * The one path that runs the relationship *backwards*: a field given by a
 * physical size (create()'s defaults, or a region drawn on the plane) but
 * stored counts-authoritative. 
 * 
 * This is only used on initial field creation, when the user draws a bounding
 * box for the field. It fits the row & dominoesPerRow to the size drawn, and
 * then shrinks the normalizeSize() will shrink the bounding box so it exactly
 * fits the outline of the dominoes created.
 * 
 * Resizes done by dragging bounding-box handles will go through setBounds() below.
 */
function fitCountsThenSize<T extends FieldSize>(field: T): T {
  const size = fieldDominoSize(field);
  const px = pitchX(size, field.dominoSpacing);
  const py = pitchY(size, field.rowSpacing);
  return normalizeSize({
    ...field,
    dominoesPerRow: fitCount(field.width, px, field.dominoSpacing),
    rows: fitCount(field.height, py, field.rowSpacing),
  });
}


/**
 * normalizeSize specialised to a full field — the shape every write path but
 * region-creation already has in hand.
 *
 * It also re-derives `position`, which normalizeSize alone cannot. Width and
 * height come from the counts, so the box's lower-left corner has to come from
 * the grid's own origin rather than stay pinned to the previous boundary: a
 * west/south handle-drag can leave a sub-pitch gap between the two (setBounds
 * only moves originDomino/originRow at whole-pitch steps), and without this the
 * next editor edit would shrink the box off its *far* edge, pushing the last
 * row or column outside a boundary whose dominoes must not move.
 *
 * The grid origin comes from gridOriginWorld — the same one layoutField
 * (modeller.tsx) uses to place column 0 and snapShapePoint quantises onto. This
 * is therefore the one place the box is re-hugged to the grid; a drag never
 * does it.
 */
export const normalizeField = (field: FieldElementDDObject): FieldElementDDObject => {
  const sized = normalizeSize(field);
  return { ...sized, position: gridOriginWorld(sized) };
};

/**
 * A field still being created, redrawn in another form factor: that form
 * factor's own default spacings, and the counts fitted afresh to `drawn`, the
 * rectangle the user drew — the size they drew is what they meant.
 *
 * Only for the dialog that opens straight after a field is drawn. An existing
 * field's form factor cannot be changed, because its colors belong to the old
 * form factor's inventory entries; choosing the size is part of creating it.
 *
 * Fits to `drawn` rather than the field's current box, which has already been
 * shrunk to the previous form factor's grid: fitting to that each time would
 * shrink the field a little more with every change. At least one row of one
 * domino is kept, so a rectangle too small for the new form factor still
 * leaves a field to see. The anchor and origins are a new field's, so the grid
 * still starts at the drawn corner.
 */
export const refitFieldFormFactor = (
  field: FieldElementDDObject,
  formFactor: FormFactorId,
  drawn: Bounds,
): FieldElementDDObject => {
  const fitted = fitCountsThenSize({
    ...field,
    ...fieldDefaults(formFactor),
    width: drawn.width,
    height: drawn.height,
  });
  return normalizeField({
    ...fitted,
    rows: Math.max(1, fitted.rows),
    dominoesPerRow: Math.max(1, fitted.dominoesPerRow),
  });
};

/**
 * How a rectangle drawn on the build plane becomes a field: the rectangle gives
 * the physical size, and the counts are fitted to it via the same
 * fitCountsThenSize create() uses — there is no FieldElementDDObject yet to
 * call normalizeField itself with, only the size subset, which is exactly what
 * normalizeSize was generalised to accept.
 *
 * Note that the original field will always have anchorX and anchorY be both the
 * position of the 0,0 domino and also the lower-left hand point of the original
 * bounding box, where the field will always start when created.
 */
function fieldFromRectangle(
  rectangle: Bounds,
  { formFactor }: DDObjectCreationContext,
): Partial<FieldElementDDObject> | undefined {
  const fitted = fitCountsThenSize({
    width: rectangle.width,
    height: rectangle.height,
    rows: 0,
    dominoesPerRow: 0,
    ...fieldDefaults(formFactor),
  });
  if (fitted.rows < 1 || fitted.dominoesPerRow < 1) return undefined;

  return {
    position: { x: rectangle.x, y: rectangle.y },
    anchorX: rectangle.x,
    anchorY: rectangle.y,
    originRow: 0,
    originDomino: 0,
    ...fitted,
  };
}

export const fieldElementDefinition: DDObjectTypeDefinition<FieldElementDDObject> = {
  type: "fieldElement",
  icon: RiGridFill,
  defaultName: "Domino Field",
  // Sized physically, with the counts left for fitCountsThenSize to fit — the
  // same path a drawn field takes.
  create: (id) =>
    fitCountsThenSize({
      id,
      type: "fieldElement",
      name: "Domino Field",
      rows: 0,
      dominoesPerRow: 0,
      ...fieldDefaults(DEFAULT_FORM_FACTOR_ID),
      width: 300,
      height: 250,
      position: { x: 0, y: 0 },
      anchorX: 0,
      anchorY: 0,
      originRow: 0,
      originDomino: 0,
    }),

  editor: FieldElementEditor,
  elementStorage: {
    typeVersion: "1.0",
    writePropertyFields: (field) => ({
      formFactor: field.formFactor,
      rows: field.rows,
      dominoesPerRow: field.dominoesPerRow,
      rowSpacing: field.rowSpacing,
      dominoSpacing: field.dominoSpacing,
      width: field.width,
      height: field.height,
      position: { x: field.position.x, y: field.position.y },
      anchorX: field.anchorX,
      anchorY: field.anchorY,
      originRow: field.originRow,
      originDomino: field.originDomino,
    }),
    // Read exactly as saved. In particular normalizeField is NOT applied: it
    // re-hugs the box to the grid, and after a handle-drag the box is
    // legitimately up to a pitch away from the dominoes (see "The field's
    // anchor model" in the root CLAUDE.md), so it would move a saved field.
    readPropertyFields: (propertyFields, { id, name }) => ({
      id,
      type: "fieldElement",
      name,
      formFactor: readOneOf(propertyFields, "formFactor", FORM_FACTOR_IDS, id),
      rows: readCount(propertyFields, "rows", id),
      dominoesPerRow: readCount(propertyFields, "dominoesPerRow", id),
      rowSpacing: readNumber(propertyFields, "rowSpacing", id),
      dominoSpacing: readNumber(propertyFields, "dominoSpacing", id),
      width: readNumber(propertyFields, "width", id),
      height: readNumber(propertyFields, "height", id),
      position: readPosition(propertyFields, "position", id),
      anchorX: readNumber(propertyFields, "anchorX", id),
      anchorY: readNumber(propertyFields, "anchorY", id),
      // Negative once an edge has shrunk past the anchor, so not counts.
      originRow: readWholeNumber(propertyFields, "originRow", id),
      originDomino: readWholeNumber(propertyFields, "originDomino", id),
    }),
  },
  modeller: FieldElementModeller,
  dominoColorable: true,
  dominoFormFactor: (field) => field.formFactor,
  // A field's rows and columns lie on straight lines, so arrow keys step
  // along them. The nearest-ahead default would give the same steps today;
  // saying so means a future gap in a row is skipped over rather than sending
  // a step diagonally into the next row.
  arrowKeysFollowAxes: true,

  // Half the clear space on each side, so an expanded domino spans exactly one
  // pitch in each axis and the field tiles edge to edge with no gaps — which is
  // the largest target that still can't be confused with its neighbour. Nothing
  // on Z: the designer camera is top-down orthographic, so vertical growth would
  // cost matrix work for no visible benefit.
  //
  // A field with no spacing at all has nothing to grow into, and undefined is
  // what disables the Expand button for it.
  dominoExpansion: (field) =>
    field.dominoSpacing <= 0 && field.rowSpacing <= 0
      ? undefined
      : {
          x0: field.dominoSpacing / 2,
          x1: field.dominoSpacing / 2,
          y0: field.rowSpacing / 2,
          y1: field.rowSpacing / 2,
          z0: 0,
          z1: 0,
        },

  // Create an identifier for every domino in the field which is based on the domino's
  // row & column values to be used for mapping to the domino color.
  // 
  // Now that the contract for this ID is that it should remain constant even as the field is resized. 
  // In other words, a domino with ID value Z (say), should continue to have that ID even after
  // resizing the field. The absolute value does not matter, it is only used as a map key.
  // 
  // This is easy for resizes the upper or right boundaries (just adding dominoes to the end of the field)
  // but becomes more complex when resizing the lower or left boundaries (these change
  // the originDomino and originRow values to allow for adding / removing dominoes or rows
  // along the lower/left boundaries).
  //
  // Subtracting originRow/originDomino turns the live row and column into the
  // dimensions index: both are zero at the anchor's domino, whatever the field's
  // current size. packFieldCellId (above) does the packing.
  dominoCellId: (field, flatIndex) => {
    const { row, col } = rowColOf(field, flatIndex);
    return packFieldCellId(row - field.originRow, col - field.originDomino);
  },

  // A field's color runs are its rows, from the bottom row up, each running
  // left to right along the "domino" dimension — so a field writes one run per
  // row. Only the current rows and dominoes are visited; colors color memory
  // still remembers for dominoes cut off by a shrink are deliberately not saved.
  dominoColorStorage: {
    dimensionNames: ["row", "domino"],
    readColorRuns: (field, colorByCell, visit) => {
      // One pair of arrays for the whole walk, refilled for every row.
      const dimensionsIndex = new Int32Array(2);
      const colors = new Uint32Array(field.dominoesPerRow);
      const firstDomino = -field.originDomino;
      for (let liveRow = 0; liveRow < field.rows; liveRow++) {
        const row = liveRow - field.originRow;
        for (let k = 0; k < field.dominoesPerRow; k++) {
          colors[k] = colorByCell.get(packFieldCellId(row, firstDomino + k)) ?? 0;
        }
        dimensionsIndex[0] = row;
        dimensionsIndex[1] = firstDomino;
        visit(dimensionsIndex, colors, field.dominoesPerRow);
      }
    },
    writeColorRun: (_field, colorByCell, dimensionsIndex, colors, count) => {
      const row = dimensionsIndex[0];
      const firstDomino = dimensionsIndex[1];
      for (let k = 0; k < count; k++) {
        const cellId = packFieldCellId(row, firstDomino + k);
        if (colors[k] === 0) colorByCell.delete(cellId);
        else colorByCell.set(cellId, colors[k]);
      }
    },
  },

  // The field's row/column-like mapping, used to carry a pattern of colors from
  // one element to another (see base.ts's contract). Note this is deliberately
  // NOT anchor-relative, unlike dominoCellId above: this describes the layout as
  // it is right now, where that one has to survive a resize. They share only the
  // rowColOf decode.
  dominoRowCol: rowColOf,
  dominoIndexAt: (field, row, col) =>
    row >= 0 && row < field.rows && col >= 0 && col < field.dominoesPerRow
      ? row * field.dominoesPerRow + col
      : undefined,

  // How far each row is from the top one, for marking out with a ruler down
  // the side of the field. Listed from the top because the Layout numbers its
  // rows from there, and grouped where its row rules fall, so the list matches
  // the printed rows.
  layoutMarkings: (field) => {
    const rowPitch = pitchY(fieldDominoSize(field), field.rowSpacing);
    // Every row, the top one being where the measuring starts.
    const distancesMm: number[] = [];
    for (let rowFromTop = 0; rowFromTop < field.rows; rowFromTop++) {
      distancesMm.push(rowFromTop * rowPitch);
    }
    return {
      title: "Row dimensions",
      order: "from the top row down",
      howMeasured:
        "Measured from the middle of the top row's dominoes to the middle of each row's, along the " +
        "side of the field.",
      distancesMm,
      groupSize: "layoutRowRules",
    };
  },

  // Half a pitch, so the lattice carries a point on every domino's center AND
  // one in the middle of every gap between them. Both are useful centers for a
  // circle: on a domino it takes an odd count each side, between two an even
  // one, and either way the counts match — which is the whole point (see
  // snapShapePoint's contract in base.ts).
  //
  // Deliberately NOT clamped to rows/dominoesPerRow. The lattice keeps going
  // past the field's own dominoes, because a shape's origin legitimately sits
  // outside it — a big circle whose arc just clips one edge is centered nowhere
  // near the field, and clamping would drag it back onto the boundary.
  snapShapePoint: (field, x, y) => {
    const base = gridBaseLocal(field);
    const size = fieldDominoSize(field);
    const stepX = pitchX(size, field.dominoSpacing) / 2;
    const stepY = pitchY(size, field.rowSpacing) / 2;
    return {
      x: base.x + Math.round((x - base.x) / stepX) * stepX,
      y: base.y + Math.round((y - base.y) / stepY) * stepY,
    };
  },

  // The anchor is exactly the point this contract asks for: it is the field's
  // original creation corner, it moves only under a whole-field translate, and
  // every domino's position is derived from it (gridOriginWorld). So a picture
  // placed relative to it keeps its registration with the grid through a resize
  // from any edge, where one placed relative to position or bounds would not.
  dominoLayoutAnchor: (field) => ({ x: field.anchorX, y: field.anchorY }),

  // The field's boundary rectangle — what CameraRig fits and frames to, what
  // SelectionTool draws its overlay/handles over and measures drags against,
  // and what CreateByRegionTool clamps a new region to. Note this is the box,
  // not the dominoes' own bounding box: after a handle-drag it can sit a
  // sub-pitch gap outside them (see the interface doc above), so it is not
  // interchangeable with the dominoes' own bounding box.
  bounds: (field) => ({
    x: field.position.x,
    y: field.position.y,
    width: field.width,
    height: field.height,
  }),

  // A field is drawn corner to corner, and the rectangle becomes a field
  // through fieldFromRectangle above.
  createByDrag: rectangleDrag(fieldFromRectangle),

  // Cursor move/resize: realise a target footprint on an existing field.
  //
  // The boundary rectangle is intended to grow around the anchorX and anchorY
  // positions, so that dominoes can be added as it grows in any dimension,
  // including adding dominoes to the bottom or left.
  // 
  // And so, after using the drag-handles to change the size, the bounding rectangle
  // may not always be aligned on a domino boundary, and that's okay. Gaps are expected
  // as the rectangle is dragged, and new columns / rows will show up only when there
  // is enough space (to the anchorX,anchorY position) to hold them.
  //
  setBounds: (field, bounds) => {

    const resized = bounds.height !== field.height || bounds.width !== field.width;
    if (!resized) {
      // This is a position change only, move the X and Y and the anchor positions together
      return {
        position: { x:bounds.x, y:bounds.y },
        anchorX: (field.anchorX - field.position.x) + bounds.x,
        anchorY: (field.anchorY - field.position.y) + bounds.y,
      };
    }

    const size = fieldDominoSize(field);
    const px = pitchX(size, field.dominoSpacing);
    const py = pitchY(size, field.rowSpacing);

    // Calculate the rows, and the dominoes per row, which now fit within the new bounding box.
    //
    // This is done first from the left/lower boundary to the anchor point, and then 
    // from the anchor point to the right/upper boundary, and then these are added together.
    //
    // Note that full px / px (domino width + spacing) are used for lower and left boundaries,
    // whereas upper and right boundaries can add a domino with just the width and no spacing.

    const xDistanceToAnchor = field.anchorX - bounds.x;
    const dominoesLeftOfAnchor = signedFitCount(xDistanceToAnchor, px, 0);
    const dominoesRightOfAnchor = signedFitCount(bounds.width - xDistanceToAnchor, px, field.dominoSpacing);
    const dominoesPerRow = dominoesLeftOfAnchor + dominoesRightOfAnchor;

    const yDistanceToAnchor = field.anchorY - bounds.y;
    const rowsBelowAnchor = signedFitCount(yDistanceToAnchor, py, 0);
    const rowsAboveAnchor = signedFitCount(bounds.height - yDistanceToAnchor, py, field.rowSpacing);
    const rows = rowsBelowAnchor + rowsAboveAnchor;

    // Too small to hold a domino — discard this drag frame (min-size guard,
    // exactly as fieldFromRectangle does).
    if (rows < 1 || dominoesPerRow < 1) return undefined;

    // Note that when resized, the anchor positions do not change, only the position.(xy) position can change.
    return {
      width: bounds.width,
      height: bounds.height,
      position: { x:bounds.x, y:bounds.y },
      dominoesPerRow,
      rows,
      originDomino: dominoesLeftOfAnchor,
      originRow: rowsBelowAnchor,
    };
  },
};


