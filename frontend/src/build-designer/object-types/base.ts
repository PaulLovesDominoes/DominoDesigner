import type { ComponentType } from "react";
import type { RemixiconComponentType } from "@remixicon/react";

import type { DominoColorClipboardItem } from "../dominoes/clipboardItem";
import type {
  DominoColorsByCell,
  ReadonlyDominoColorsByCell,
} from "../dominoes/colorMemory";
import type { DominoSelectionEntry } from "../dominoes/selectionStore";
import type { DominoOrientation } from "../dominoes/object-model";
import type { Bounds, Position } from "../../types";
import type { FormFactorId } from "../../form-factors/registry";
import type { ElementOrigin } from "../build-model/elementOrigin";
import type { ResizeHandleId } from "../canvas/resizeHandles";

/** System-generated unique id for a DDObject in the hierarchy, e.g. "DDO-1". */
export type DDObjectId = string;

/** Properties common to every DDObject in the build hierarchy. */
export interface DDObjectBase {
  /** System-generated unique id, immutable, of the form "DDO-#". */
  id: DDObjectId;
  /** User-friendly name; defaults per DDObject type. */
  name: string;
  /** Registry key / discriminant identifying the DDObject's type. */
  type: string;
  /**
   * Where the element came from, when it was made in another build; absent
   * for one made here. Common to every type, like `name`, so the shared file
   * reader and writer handle it rather than each type (build-model/elementOrigin.ts
   * has the rules).
   */
  origin?: ElementOrigin;
  /**
   * How far the element is turned on the build plane, in degrees clockwise
   * seen from above (as on screen), about the middle of its bounds(), kept
   * between -360 and 360; absent means not turned. Its bounds() and every other property stay in its own
   * unturned frame, and the registry turns them into the world
   * (object-types/turnOnPlane.ts). Common to every type, like `origin`.
   */
  rotation?: number;
}

/**
 * Props handed to a DDObject type's property editor by the standard properties
 * dialog. `update` writes through to the store immediately — the dialog owns
 * the Save/Cancel semantics, so editors never buffer a draft of their own.
 */
export interface DDObjectEditorProps<T extends DDObjectBase = DDObjectBase> {
  ddObject: T;
  update: (patch: Partial<T>) => void;
}

/**
 * Props handed to a DDObject type's modeller by the scene walker. Modellers are
 * pure functions of their DDObject — the walker owns the store subscription.
 */
export interface DDObjectModellerProps<T extends DDObjectBase = DDObjectBase> {
  ddObject: T;
}

/**
 * A domino's place in its parent's own row/column-like ordering. See
 * `dominoRowCol` below for what "row/column-like" means for a type that isn't
 * literally a grid.
 */
export interface DominoRowCol {
  row: number;
  col: number;
}

/**
 * Extra size added to a domino's drawn footprint, in mm, per side: x0/y0/z0 on
 * the -X/-Y/-Z faces, x1/y1/z1 on the +X/+Y/+Z. Per side rather than per axis so
 * a type whose dominoes don't sit centered in the room around them can grow into
 * the space it actually has, rather than growing symmetrically and overlapping on
 * one edge. See `dominoExpansion` below.
 */
export interface DominoExpansion {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

/** A point or a direction in the world, in mm: X and Y across the build plane, Z up. */
export interface WorldVector {
  x: number;
  y: number;
  z: number;
}

/**
 * The flat surface an element lays its dominoes out on, and where it sits in
 * the world. See `dominoSurface` on DDObjectTypeDefinition.
 *
 * The surface has 2D coordinates of its own, in mm, like the build plane's:
 * x across it and y up it, from its lower-left corner. `DominoData.positions`
 * are in these coordinates. `across` and `up` say which way those two run in
 * the world; the way out of the surface, which a domino stands up into, is
 * the third direction at right angles to both (across × up, which is +Z for
 * the build plane).
 */
export interface DominoSurface {
  /** Where the surface's lower-left corner is, in the world. */
  origin: WorldVector;
  /** The surface's x, as a unit vector in the world. */
  across: WorldVector;
  /** The surface's y, as a unit vector in the world, at right angles to `across`. */
  up: WorldVector;
  /** How far the surface reaches along `across`, mm. */
  width: number;
  /** How far the surface reaches along `up`, mm. */
  height: number;
}

/**
 * What the app has decided for a new element before its type builds it, passed
 * to `createByDrag`'s `create`. A type reads what applies to it.
 */
export interface DDObjectCreationContext {
  /**
   * A domino-producing type has to know its form factor before it can work out
   * how many dominoes fit what was drawn; the store remembers the one last
   * chosen (see store.ts's newElementFormFactor). A type with no dominoes
   * ignores it.
   */
  formFactor: FormFactorId;
  /**
   * The build plane's footprint. A new element must lie wholly on it, and the
   * placement tool refuses one that doesn't. Both points of the drag are
   * already on it, which is enough for a rectangle; a type whose shape reaches
   * past its two points (a circle round its center) shrinks itself to fit.
   */
  planeBounds: Bounds;
}

/**
 * The two ends of the drag that creates an element, in build-plane mm: where
 * the button went down, and where the pointer is now (or was let go).
 */
export interface CreationDrag {
  start: Position;
  end: Position;
}

/**
 * Props handed to a type's creation preview, which is drawn inside the
 * designer's <Canvas> while the drag is under way.
 */
export interface DDObjectCreationPreviewProps {
  drag: CreationDrag;
  /** See DDObjectCreationContext.planeBounds; the preview should show what `create` will make. */
  planeBounds: Bounds;
  /** Height above the build plane to draw at, chosen by the placement tool so the preview sits above the plane. */
  z: number;
}

/** See `createByDrag` on DDObjectTypeDefinition. */
export interface DDObjectCreationByDrag<T extends DDObjectBase = DDObjectBase> {
  /** What to draw while dragging: an R3F component, like a type's modeller. */
  Preview: ComponentType<DDObjectCreationPreviewProps>;
  /**
   * The creation patch the drag makes (merged over create()'s defaults), or
   * undefined when it is too small to make anything — the tool then discards
   * the drag rather than creating a degenerate element.
   */
  create(drag: CreationDrag, context: DDObjectCreationContext): Partial<T> | undefined;
}

/** A straight line, from one point to another. */
export interface LineSegment {
  from: Position;
  to: Position;
}

/**
 * What the build plans need from a type whose dominoes don't stand in rows and
 * columns on the page, such as a circle field's, which run round circles. See
 * `nonGridBuildPlan` on DDObjectTypeDefinition.
 */
export interface DDObjectNonGridBuildPlan<T extends DDObjectBase = DDObjectBase> {
  /**
   * What one of its rows (in `dominoRowCol`'s sense) is called in a plan, where
   * a grid says "Row", and the same word for several.
   */
  rowName: string;
  rowNamePlural: string;
  /**
   * One or two sentences saying how its rows and columns are numbered, where a
   * grid's are simply counted from its upper left. Shown with the CSV export,
   * whose grid has nothing else to say which cell is which domino.
   */
  numberingExplanation: string;
  /**
   * How a row is cut into batches, in a few lowercase words ("one per quarter
   * circle"). The Sort Plan shows it where a grid has its batch size.
   */
  batchRule: string;
  /**
   * The columns, in `dominoRowCol`'s numbering, where each batch of `row`
   * starts: in increasing order, the first being the row's first column. A row
   * that is one batch gives just that first column.
   */
  batchStartColumns(ddObject: T, row: number): readonly number[];
  /**
   * Declared when the Layout may print one page per batch, page k holding the
   * k-th batch of every row (a circle field's four quarters). A row of only one
   * batch goes on the first page.
   */
  batchPages?: {
    /** What the Layout option for them is called ("Four quarter pages"). */
    optionLabel: string;
    /** Each page's name, in batch order ("Lower right quarter", …). */
    names: readonly string[];
  };
  /**
   * Optional straight lines the Layout draws under the dominoes to help the
   * builder find their way round (a circle field's four axes, where its
   * batches start). In the same mm as `DominoData.positions`: from the lower
   * left of the element's `bounds()`, y up.
   */
  layoutGuideLines?(ddObject: T): readonly LineSegment[];
}

/**
 * What the build plans need from a type whose dominoes do stand in rows on the
 * page, but not as squarely as a field's: a heck wall's, which count up from
 * the bottom and are staggered like bricks, or a fall wall's, which are built
 * as several walls joined together. See `gridBuildPlan` on
 * DDObjectTypeDefinition.
 */
export interface DDObjectGridBuildPlan<T extends DDObjectBase = DDObjectBase> {
  /**
   * True when its rows are numbered from the bottom, so plan row 1 is the
   * bottom row: in the Layout's page headers and row rules, the Sort Plan's
   * order and the CSV's row numbers. The bottom row still prints at the bottom
   * of the page. Otherwise row 1 is the top row, as on a field.
   */
  rowsCountUp: boolean;
  /**
   * True when each row's dominoes sit between those of the rows beside it, as
   * bricks do, so a column number is a place along its row rather than a
   * straight line across the rows. The Layout then draws no column rules and
   * hides its column options, and may cut a page between any two columns.
   */
  staggeredColumns: boolean;
  /**
   * One or two sentences saying how its rows and columns are numbered, for the
   * CSV export, whose grid has nothing else to say which cell is which domino.
   */
  numberingExplanation: string;
  /**
   * Optional: the pieces the element is built as, when it is several joined
   * together (a fall wall's walls). Declaring it puts the Layout's thick lines
   * at the joins in place of every so many rows and columns, lets a page end
   * only at a join (unless the user lets it end anywhere), and makes each piece
   * of a row one batch in the Sort Plan.
   */
  sections?(ddObject: T): DDObjectGridSections;
}

/** Where the pieces of an element built as several joined together begin. */
export interface DDObjectGridSections {
  /** What one piece is called, in lowercase ("wall"), and the same word for several. */
  name: string;
  namePlural: string;
  /**
   * The first row of each piece up the element, in `dominoRowCol`'s numbering,
   * in increasing order; the first is the element's own first row.
   */
  firstRows: readonly number[];
  /** The same for the columns, left to right. */
  firstColumns: readonly number[];
}

/** Distances for a builder to mark out, listed on the Layout's legend page. */
export interface LayoutMarkings {
  /** What they are, as a heading in sentence case ("Circle dimensions"). */
  title: string;
  /** The order they are listed in, in a few lowercase words ("from inside out"). */
  order: string;
  /** Where each is measured from and to, in a sentence. */
  howMeasured: string;
  /** The distances, in mm, in the order they are listed. */
  distancesMm: readonly number[];
  /**
   * Where a `||` is written, so a long list can be followed: between every this
   * many, or, for a type whose distances are one per printed row in the order
   * the rows are numbered (row 1 first), `"layoutRowRules"` — wherever the
   * Layout draws a rule between two rows, so the list lines up with the printed
   * rules however the user sets them.
   */
  groupSize: number | "layoutRowRules";
}

/**
 * The contract every DDObject-type module implements. Registering a type is a
 * matter of exporting one of these; the store and the sidebar hierarchy drive
 * everything off the registry's accessors rather than per-type branching, so
 * new types (including third-party ones) plug in without touching the rest of
 * the app.
 */
export interface DDObjectTypeDefinition<T extends DDObjectBase = DDObjectBase> {
  /** Discriminant, must match the key this definition is registered under. */
  type: string;
  /** Icon shown for DDObjects of this type (e.g. in the sidebar hierarchy). */
  icon: RemixiconComponentType;
  /** Default user-friendly name for new DDObjects of this type. */
  defaultName: string;
  /** Build an initial instance of this type with default values. */
  create(id: DDObjectId): T;
  /** Editor for this type's properties, rendered in the properties dialog. */
  editor: ComponentType<DDObjectEditorProps<T>>;
  /**
   * How an element of this type is written into a saved design's JSON structure
   * and read back out (notes/Build Model Format.md §4.3, §8). Required: an
   * element whose type couldn't be saved would silently vanish from every
   * saved design.
   *
   * A type handles only its own **property fields** — everything but the id,
   * `type`, `typeVersion` and `name`, which the shared reader and writer
   * (build-model/file/) handle for every element alike.
   *
   * **The property fields' names, and what their values mean, are part of the
   * file format**, so changing them means raising `typeVersion`:
   * - **the minor number** (1.0 -> 1.1) when fields are only *added*.
   *   `readPropertyFields` must then still accept the older minor versions,
   *   giving the missing fields their defaults;
   * - **the major number** (1.1 -> 2.0) for anything else — a field renamed,
   *   removed, or given a new meaning — together with an
   *   `upgradePropertyFields` step from the old major.
   * A file with a newer version than the type's, even only a newer minor, is
   * refused: reading it would drop the fields this app doesn't know about the
   * next time the design is saved.
   */
  elementStorage: {
    /** The current version of this type's property fields, "major.minor". */
    typeVersion: string;
    /**
     * This element's property fields, as the JSON structure holds them: plain
     * JSON values only (hex colors without their "#", see readPropertyFields.ts).
     */
    writePropertyFields(ddObject: T): Record<string, unknown>;
    /**
     * Builds an element from its property fields, checking every value with the
     * helpers in build-model/file/readPropertyFields.ts, which throw a
     * BuildFileError naming the element. Reads exactly what was saved: it must
     * not re-derive or "fix" anything, or a load would not give back the design
     * that was saved.
     */
    readPropertyFields(
      propertyFields: Readonly<Record<string, unknown>>,
      common: { id: DDObjectId; name: string },
    ): T;
    /**
     * Turns the property fields of major version `fromMajorVersion` into those
     * of the next major version. Called once per major version a file is behind.
     * Absent until the type first changes major version.
     */
    upgradePropertyFields?(
      propertyFields: Record<string, unknown>,
      fromMajorVersion: number,
    ): Record<string, unknown>;
  };
  /**
   * Optional three.js scene-building for this type, drawn inside the designer's
   * <Canvas>. Types with no visual representation omit it, and Scene.tsx skips
   * them.
   */
  modeller?: ComponentType<DDObjectModellerProps<T>>;
  /**
   * Optional footprint of a given instance, used by the camera to fit and
   * frame. Types with no spatial extent omit it, and the camera skips them.
   * May also return undefined per-instance, for a type whose footprint depends
   * on data that hasn't been generated yet.
   */
  bounds?(ddObject: T): Bounds | undefined;
  /**
   * Whether the element takes up a circle centered in its bounds() rather than
   * the whole rectangle, as a circle field does. Turning such an element never
   * changes the room it takes on the build plane, so it can turn while touching
   * an edge. Defaults to false.
   */
  footprintIsRound?: boolean;
  /**
   * Whether instances of this type can be selected and directly manipulated on
   * the canvas / in the hierarchy. Defaults to selectable; set false to opt out
   * (the root BuildPlane does — it is the world frame, not a movable object).
   * A type is only actually selectable when it also declares `bounds()`, since
   * the selection overlay needs a footprint to draw.
   */
  selectable?: boolean;
  /**
   * Whether the properties dialog shows its Name field for this type. Defaults
   * to true. The build plane sets it false: its name is the build's name, which
   * is edited at the top of the sidebar instead.
   */
  nameEditedInPropertiesDialog?: boolean;
  /**
   * Whether instances of this type expose a domino coloring mode (double-click on
   * the canvas or in the object hierarchy to select/arrange their dominoes).
   * Defaults to false. Most domino-producing types will eventually set this
   * true — false is simply the correct default until a type has actually
   * finished implementing domino coloring.
   */
  dominoColorable?: boolean;
  /**
   * For domino-producing types only: which form factor (`form-factors/`) this
   * instance's dominoes are. No element mixes form factors, so this is one
   * answer per element rather than per domino. Generic code reads it through
   * the registry rather than assuming pro: `getDominoSize` for how big the
   * dominoes are, and `getDominoFormFactor` for which inventory colors can be
   * used on them — an inventory color belongs to one form factor. A type that
   * omits it gets the default form factor.
   */
  dominoFormFactor?(ddObject: T): FormFactorId;
  /**
   * For domino-producing types only: how every domino of this instance sits on
   * its surface — standing, sideways or flat (dominoes/object-model.ts's
   * ORIENTATION). One answer per element: the footprint that hit tests, image
   * sampling and the build plans measure is worked out from it once for the
   * whole element. The type's modeller writes the same value into every
   * domino's `orientations`, which is what the drawing reads. A type that omits
   * it lays its dominoes standing.
   */
  dominoOrientation?(ddObject: T): DominoOrientation;
  /**
   * For domino-producing types only: the flat surface this instance lays its
   * dominoes out on (see DominoSurface), which `DominoData.positions` are
   * measured on. The drawing puts the dominoes there, and domino coloring
   * looks straight at it.
   *
   * A type that omits it lays its dominoes on the build plane, from the
   * lower-left corner of its bounds() — every field and circle field. A heck
   * wall declares the face of its tilted board.
   */
  dominoSurface?(ddObject: T): DominoSurface;
  /**
   * For domino-producing types only: the flat plane domino coloring looks
   * straight at, for a type whose dominoes are colored from a different side
   * than the one they are laid out on. A fall wall's dominoes stand on its
   * stairs, laid out on the build plane, but are colored looking at the front
   * of the wall, where each row hides the bottom of the row behind it.
   *
   * A type that omits it is colored looking straight at its domino surface,
   * which is every type whose dominoes all face the camera whole.
   */
  dominoColoringPlane?(ddObject: T): DominoSurface;
  /**
   * For a type standing up off the build plane: the plane a click on it lands
   * on, above its footprint, when the plane it is colored on isn't what is
   * seen. A fall wall is colored on its upright front, but its upper walls
   * stand further back, so it is clicked on the slope from the front of its
   * floor row up to the back of its top wall.
   *
   * A type that omits it is clicked on its coloring plane, which suits a heck
   * wall: that is its board.
   */
  pickPlane?(ddObject: T): DominoSurface;
  /**
   * For domino-producing types only: set to true to make domino coloring's
   * arrow keys step only straight ahead, to the nearest domino whose center
   * lies within the starting domino's own span across the direction of travel
   * — so Left/Right stay in the row and Up/Down in the column. See
   * dominoes/object-model.ts's nearestInDirection. A type declaring it must not
   * turn its dominoes on the surface.
   *
   * Any type whose dominoes lie in straight rows and columns can declare it (a
   * field does). A type whose rows are staggered needs it: a heck wall's
   * nearest neighbor one row up is closer than the next domino along the row,
   * so the default nearest-ahead rule would step diagonally. A type that omits
   * it steps to the nearest domino roughly ahead, which a circle field relies
   * on, since nothing on it lines up.
   */
  arrowKeysFollowAxes?: boolean;
  /**
   * For domino-producing types only: how far to grow each domino's *drawn*
   * footprint while domino coloring mode's Expand toggle is on, so tightly-spaced
   * dominoes are easier to click and rubber-band. Purely a view aid — it never
   * touches the stored layout, is not undoable, and resets on leaving the mode.
   *
   * The type decides the amount from its own layout knowledge (a field grows by
   * half its spacing on each side, so grown dominoes tile edge to edge). Returning
   * undefined means this instance has nothing to gain from expanding, which is
   * also what disables the toolbar button — one member is deliberately both the
   * amount and the capability flag.
   */
  dominoExpansion?(ddObject: T): DominoExpansion | undefined;
  /**
   * For domino-producing types only: a stable identifier for the domino at
   * `flatIndex`, given the ddObject's CURRENT layout parameters. Used by
   * dominoes/colorMemory.ts to preserve colors across a regenerate (resize,
   * remount, undo) even though a flat index's meaning can shift whenever a
   * type's own layout parameters change. **Stability contract**: the id
   * returned for a given logical cell must not depend on the parent's
   * current physical size — the same cell must always map to the same id
   * regardless of how many dominoes the parent currently has, or memory
   * recorded at one size becomes meaningless (or, worse, silently wrong)
   * when looked up at another. fieldElement encodes each cell's `(row, col)`
   * *relative to its anchor* — the live 0-based row/col minus the persisted
   * `originRow`/`originDomino`, which count how many rows, and dominoes in a
   * row, currently sit before that anchor — precisely so that a resize from any edge doesn't
   * change a pre-existing domino's id. The anchor-relative values go negative
   * when the bottom or left edge grows outward past the anchor, hence the bias
   * its encoding adds. The *decode*
   * from `flatIndex` to the live `(row, col)` depends on the current
   * `dominoesPerRow`; the anchor-relative meaning laid over it never does.
   * circleField packs (circle, place round it), which a change of size or
   * spacing never alters.
   * Types with no cell-id function simply don't get color preservation
   * across a regenerate.
   *
   * A cell id is the type's *private* packing of the domino's dimensions index
   * (see `dominoColorStorage` below) into one number, for use as a Map key.
   * Nothing outside the type ever unpacks one: elsewhere a cell id is only ever
   * a key of a `DominoColorsByCell` map, handed back to this type.
   */
  dominoCellId?(ddObject: T, flatIndex: number): number;
  /**
   * For domino-producing types: how this type's colors are written to and
   * read from a saved design. A saved file names each domino by its
   * **dimensions index** — one integer per dimension, e.g. `43:-3` for a field
   * (row 43, domino -3), counted from the element's anchor (spec §5.2) — and
   * stores colors as **runs**: a starting dimensions index, then the colors of
   * consecutive dominoes along the last dimension (spec §5.3).
   *
   * The type produces and consumes whole runs, so its cell-id packing never
   * leaves it and nothing here involves a flat index.
   *
   * Contract:
   * - **Every current domino is in exactly one run** of `readColorRuns`. Only
   *   current dominoes: colors color memory still remembers for dominoes cut
   *   off by a shrink are not saved.
   * - **A run's colors go along the last dimension**, one per domino.
   * - **`visit` must not keep the arrays it is handed.** `readColorRuns` makes
   *   one `dimensionsIndex` and one `colors` array per call and refills them for
   *   every run (`count` says how much of `colors` this run uses), so nothing is
   *   allocated per run or per domino. A caller copies whatever it keeps.
   * - **Reading and writing agree**: writing a type's runs into an empty map
   *   and reading them back gives the same runs.
   * - **`writeColorRun` deletes the entry for a 0** rather than storing it,
   *   since the map holds painted dominoes only. Deleting rather than skipping
   *   keeps a write correct into a map that already holds colors.
   * - **The dimension names, and what the values mean, are part of the file
   *   format.** Changing either breaks every file already saved unless the
   *   type's `typeVersion` is raised with an upgrade (spec §8).
   *
   * Colors are this app's in-memory color ids (inventory numbers, hidden flag
   * included, 0 for unassigned); turning them into a file's palette numbers is
   * the file code's job.
   *
   * The map is passed in rather than looked up, because a DDObject is plain
   * data with no link to color memory, and because the map in question is not
   * always color memory's own: a save reads a `BuildModel`'s copy, and a
   * load fills a fresh map before it goes into memory.
   *
   * A type declaring this must also declare `dominoCellId`, since the keys of
   * the maps it reads and writes are its cell ids.
   */
  dominoColorStorage?: {
    /** The dimensions' names, as a file writes them, e.g. ["row", "domino"]. */
    dimensionNames: readonly string[];
    /**
     * Calls `visit` once per run of this instance's current dominoes, each
     * domino's color read from `colorByCell` (0 where it has no entry).
     */
    readColorRuns(
      ddObject: T,
      colorByCell: ReadonlyDominoColorsByCell,
      visit: (dimensionsIndex: Int32Array, colors: Uint32Array, count: number) => void,
    ): void;
    /**
     * Writes the first `count` of `colors` into `colorByCell`, for consecutive
     * dominoes along the last dimension starting at `dimensionsIndex`.
     */
    writeColorRun(
      ddObject: T,
      colorByCell: DominoColorsByCell,
      dimensionsIndex: ArrayLike<number>,
      colors: ArrayLike<number>,
      count: number,
    ): void;
  };
  /**
   * For domino-producing types: where `flatIndex` sits in this instance's own
   * row/column-like ordering, and (`dominoIndexAt`) the inverse. Together they
   * are what lets a pattern of colors copied from one element be pasted onto a
   * *different* kind of element — dominoes are organised into lines by their
   * very nature, so nearly every element type is row/col-like under some
   * reading: a field is literally rows and columns; concentric circles are
   * polar (row = which circle, col = place round it);
   * a line is row 0, col 0..n; a wall is a short wide field.
   *
   * Contract:
   * - **Inverses** over the live range:
   *   `dominoIndexAt(dd, dominoRowCol(dd, i)) === i`.
   * - **Structurally meaningful**: dominoes adjacent in the physical layout
   *   differ by 1 in exactly one coordinate. That adjacency is the whole
   *   transferable content of a pattern; a mapping that merely enumerated the
   *   dominoes would satisfy the inverse law and still paste noise.
   * - **Not required to be stable across resizes**, unlike `dominoCellId`,
   *   which must survive one. The two answer different questions —
   *   `dominoCellId` is an opaque persistent identity, this is live geometry —
   *   so a type may implement the former in terms of the latter (fieldElement
   *   does), but they must not be merged.
   * - **No normalisation.** Values need no particular origin; paste works
   *   relative to the copied pattern's own min corner.
   * - For planar types, `row` should increase in the direction the user
   *   perceives as **up** and `col` to the right, so paste's corner
   *   correlation lands on the visual upper-left. Non-planar types define
   *   their own convention and the correlation becomes structural rather than
   *   visual — the correct generalisation, not a compromise.
   *
   * A type declaring neither simply gets no cross-element paste.
   */
  dominoRowCol?(ddObject: T, flatIndex: number): DominoRowCol;
  /**
   * The inverse of `dominoRowCol` — see its contract. Returns undefined when
   * (row, col) falls outside this instance's dominoes, and *that return is the
   * per-type control over paste's edge behavior*: a field rejects out-of-range
   * so a stamped pattern is clipped at the boundary, whereas circleField wraps
   * `col` all the way round its circle while still rejecting a `row` that is no
   * circle.
   */
  dominoIndexAt?(ddObject: T, row: number, col: number): number | undefined;
  /**
   * Optional, for a type whose dominoes don't stand in rows and columns on the
   * page (see DDObjectNonGridBuildPlan). Declaring it changes the build plans
   * in two ways: the Layout prints the whole element on one page, scaled to
   * fit, since cutting it into pages by column ranges needs a grid; and each
   * row is cut into batches by the type's own rule instead of by the Sort
   * Plan's template size. A type without it is printed as a grid.
   */
  nonGridBuildPlan?: DDObjectNonGridBuildPlan<T>;
  /**
   * Optional, for a type printed as a grid whose rows count from the bottom,
   * whose columns are staggered, or which is built in sections (see
   * DDObjectGridBuildPlan). A type with neither this nor `nonGridBuildPlan` is
   * printed as a field is.
   */
  gridBuildPlan?: DDObjectGridBuildPlan<T>;
  /**
   * Optional distances a builder measures out on the floor with a ruler before
   * setting up, so the element doesn't drift as it is built (a circle field's
   * distance from its center to each circle, a field's from its top row to
   * each row). The Layout always lists them on its legend page.
   */
  layoutMarkings?(ddObject: T): LayoutMarkings;
  /**
   * Snap an arbitrary point in mm on the plane this instance is colored on —
   * the space its dominoes' faces are in (dominoes/faces.ts), which is the
   * space DominoData.positions lives in for every type but one colored on a
   * plane of its own — onto its own grid.
   *
   * Domino coloring mode's shape-select gestures use it so a shape can be placed
   * on the lattice rather than wherever the cursor happened to land. That is
   * what makes a circle symmetric: it is impossible to click exactly on a
   * domino's midpoint or exactly between two, and a center a hair off takes a
   * different count on each side. With the center snapped, the midpoints are
   * symmetric about it and the count matches at *every* radius.
   *
   * Declaring it is the whole of "this type has a grid" — a type that omits it
   * is simply never snapped, and shape-select substitutes an identity so no
   * variant has to branch on support. What counts as a snap point is entirely
   * the type's business; a field offers every domino's center plus every
   * midpoint between them.
   *
   * Must NOT clamp to the instance's current extent. A shape's origin
   * legitimately sits outside it — a large circle whose arc merely clips the
   * field is centered well away from it — so the lattice returned here is
   * conceptually infinite.
   */
  snapShapePoint?(ddObject: T, x: number, y: number): { x: number; y: number };
  /**
   * The point on the build plane, in world mm, that this instance's dominoes
   * keep their positions against — the origin anything laid *over* the grid must
   * be placed relative to.
   *
   * The boundary box is the wrong origin for that, which is the whole reason
   * this member exists. Dragging a field's west or south handle moves its
   * `position` while every existing domino deliberately stays exactly where it
   * was on the build plane, their parent-relative coordinates being recomputed
   * to compensate (see CLAUDE.md's "The field's anchor model"). So a picture
   * stored against `position` would slide out of registration with the very
   * dominoes it is there to be matched against, by exactly that delta. A field
   * returns its anchor, which is the point that does not move.
   *
   * Declaring it is the whole of "this type has such a point". A type that omits
   * it falls back to the lower-left corner of its domino surface (its bounds()
   * corner, for a type on the build plane), which is right for a type whose box
   * and grid are the same thing. Only a type laying its dominoes on the build
   * plane can declare one, since it is a point on the plane.
   */
  dominoLayoutAnchor?(ddObject: T): { x: number; y: number };
  /**
   * Optional override of how copied domino colors land on this instance.
   * Returns the flat indices to recolor and each one's colorId, or undefined
   * when the paste means nothing here.
   *
   * Declaring this is rarely necessary: paste defaults to the generic
   * row/col algorithm in dominoes/rowColPaste.ts, which works for any type
   * declaring `dominoRowCol`/`dominoIndexAt` — nothing overrides it today.
   * It exists so a type whose paste semantics genuinely differ from
   * corner-correlation-plus-tiling isn't forced into them. Implementations
   * must be pure; the caller applies the result as one undoable operation.
   */
  pasteDominoColors?(
    ddObject: T,
    item: DominoColorClipboardItem,
    selection: DominoSelectionEntry,
  ): Array<[index: number, colorId: number]> | undefined;
  /**
   * Optional: realise a target footprint on this instance — the write path for
   * cursor-based move and resize, the manipulation analogue of
   * `createByDrag`. Returns the store patch that makes the instance occupy
   * `bounds`, or undefined if the target is too small/invalid (the manipulation
   * tool then discards that drag frame, keeping the last valid state). Per-type
   * because each type maps a rectangle onto its own position/size fields.
   *
   * `handle` is the resize handle being dragged, and is absent for a move. A
   * rectangle can be read without it, but a shape that keeps its proportions
   * needs it: a circle field keeps its center still and takes its new radius
   * from whichever edge the handle drives. The tools build each frame's
   * rectangle from where the drag started, while handing over the element as it
   * is now, so the rectangle alone can't always say which edge moved.
   */
  setBounds?(ddObject: T, bounds: Bounds, handle?: ResizeHandleId): Partial<T> | undefined;
  /**
   * Optional: which of the eight resize handles round bounds() are drawn for
   * this instance, for a type whose footprint can only change in some
   * directions. A heck wall's depth on the plane follows from its height and
   * tilt, so it offers only its east and west handles. A type that omits it
   * gets all eight.
   */
  resizeHandles?(ddObject: T): readonly ResizeHandleId[];
  /**
   * Optional: how an element of this type is drawn onto the build plane with a
   * press and a drag. A type without it can't be placed from the New menu.
   *
   * The placement tool (canvas/CreateByRegionTool.tsx) owns everything every
   * type shares — arming, the plane that catches the drag, keeping both points
   * on the build plane, Escape, and opening the dialog — and hands the type
   * the two points. What the points mean, and what is drawn between them while
   * dragging, is the type's: a field takes them as opposite corners, a circle
   * field as the center and a point on the edge. `rectangleDrag`
   * (object-types/creationDrag.tsx) supplies the common rectangular case.
   */
  createByDrag?: DDObjectCreationByDrag<T>;
}

/**
 * Element type for the registry map. `editor` puts T in a contravariant
 * position, so concrete definitions aren't assignable to
 * DDObjectTypeDefinition<DDObjectBase>; the registry erases T instead and the
 * accessor casts back. This is the one place that erasure is allowed.
 */
export type AnyDDObjectTypeDefinition = DDObjectTypeDefinition<any>;