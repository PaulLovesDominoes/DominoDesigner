import type { ComponentType } from "react";

import type {
  AnyDDObjectTypeDefinition,
  DDObjectCreationByDrag,
  DDObjectEditorProps,
  DDObjectId,
  DDObjectGridBuildPlan,
  DDObjectGridSections,
  DDObjectModellerProps,
  DDObjectNonGridBuildPlan,
  DDObjectTypeDefinition,
  DominoExpansion,
  DominoRowCol,
  DominoSurface,
  LayoutMarkings,
} from "./base";
import type { AnyElementLayout, PlanCoordinates } from "../build-plan/layout/elementLayout";
import { ORIENTATION, type DominoOrientation } from "../dominoes/object-model";
import type {
  DominoColorsByCell,
  ReadonlyDominoColorsByCell,
} from "../dominoes/colorMemory";
import type { Bounds } from "../../types";
import type { DominoSize } from "../../form-factors/base";
import {
  DEFAULT_FORM_FACTOR_ID,
  getFormFactorSize,
  type FormFactorId,
} from "../../form-factors/registry";
import type { DominoColorClipboardItem } from "../dominoes/clipboardItem";
import type { DominoSelectionEntry } from "../dominoes/selectionStore";
import { buildPlaneDefinition, type BuildPlaneDDObject } from "./buildPlane/object-model";
import { fieldElementDefinition, type FieldElementDDObject } from "./fieldElement/object-model";
import { circleFieldDefinition, type CircleFieldDDObject } from "./circleField/object-model";
import { heckWallDefinition, type HeckWallDDObject } from "./heckWall/object-model";
import { fallWallDefinition, type FallWallDDObject } from "./fallWall/object-model";
import { RESIZE_HANDLES, type ResizeHandleId } from "../canvas/resizeHandles";
import {
  boundsMiddle,
  keepInPlaceShift,
  turnedBoundsOutline,
  turnGroupPosition,
  turnPointAbout,
  turnRadians,
  turnSurfaceAbout,
} from "./turnOnPlane";

// ── Register DDObject types here (name → definition module) ──
// Adding a type: create an object-types/<name>.ts implementing
// DDObjectTypeDefinition, then add it to this map and to the DDObject union below.
export const DD_OBJECT_TYPES = {
  buildPlane: buildPlaneDefinition,
  fieldElement: fieldElementDefinition,
  circleField: circleFieldDefinition,
  heckWall: heckWallDefinition,
  fallWall: fallWallDefinition,
} satisfies Record<string, AnyDDObjectTypeDefinition>;

/** Union of all registered DDObject-type names. */
export type DDObjectType = keyof typeof DD_OBJECT_TYPES;

/** Union of all concrete DDObject shapes — one member per registered type. */
export type DDObject =
  | BuildPlaneDDObject
  | FieldElementDDObject
  | CircleFieldDDObject
  | HeckWallDDObject
  | FallWallDDObject;

// ── Registry-driven accessors — no per-type switch anywhere else ──

export const getDDObjectIcon = (type: DDObjectType) => DD_OBJECT_TYPES[type].icon;

export const getDDObjectDefaultName = (type: DDObjectType) =>
  DD_OBJECT_TYPES[type].defaultName;

export const createDDObject = (type: DDObjectType, id: DDObjectId): DDObject =>
  DD_OBJECT_TYPES[type].create(id) as DDObject;

/** Whether `name` is a registered type — used to refuse a type a file names but this app lacks. */
export const isDDObjectType = (name: string): name is DDObjectType =>
  Object.prototype.hasOwnProperty.call(DD_OBJECT_TYPES, name);

/**
 * How elements of this type are written to and read from a saved design's JSON
 * structure. See `elementStorage`'s contract in base.ts. Cast as per
 * getDDObjectEditor.
 */
export const getElementStorage = (type: DDObjectType) =>
  DD_OBJECT_TYPES[type].elementStorage as DDObjectTypeDefinition<DDObject>["elementStorage"];

/**
 * The property editor to render for a DDObject of this type. The cast undoes
 * the registry's type erasure (see AnyDDObjectTypeDefinition); callers pass the
 * matching DDObject, which the definition's own typing already guarantees.
 */
export const getDDObjectEditor = (type: DDObjectType) =>
  DD_OBJECT_TYPES[type].editor as ComponentType<DDObjectEditorProps<DDObject>>;

/**
 * The three.js modeller for a DDObject of this type, or undefined for types with
 * no visual representation yet. Cast as per getDDObjectEditor.
 */
export const getDDObjectModeller = (type: DDObjectType) =>
  DD_OBJECT_TYPES[type].modeller as
    | ComponentType<DDObjectModellerProps<DDObject>>
    | undefined;

/**
 * This DDObject's footprint on the build plane, or undefined if its type declares
 * none (it has no spatial extent the camera can use). Takes the DDObject, not the
 * type, because the footprint depends on the instance's values. The cast undoes
 * the registry's type erasure, same as getDDObjectEditor: indexing by a union
 * `type` otherwise intersects the per-type bounds params down to `never`.
 */
export const getDDObjectBounds = (ddObject: DDObject): Bounds | undefined => {
  const bounds = DD_OBJECT_TYPES[ddObject.type].bounds as
    | ((ddObject: DDObject) => Bounds | undefined)
    | undefined;
  return bounds?.(ddObject);
};

/**
 * Whether this DDObject can be selected and directly manipulated. A type opts
 * out with `selectable: false` (the root BuildPlane does); callers that draw
 * the selection overlay additionally require `getDDObjectBounds` to be defined.
 */
export const isDDObjectSelectable = (ddObject: DDObject): boolean =>
  DD_OBJECT_TYPES[ddObject.type].selectable !== false;

/** Whether the properties dialog shows its Name field for this DDObject's type. */
export const isNameEditedInPropertiesDialog = (ddObject: DDObject): boolean =>
  DD_OBJECT_TYPES[ddObject.type].nameEditedInPropertiesDialog !== false;

/**
 * Whether this DDObject exposes a domino coloring mode (double-click to
 * select/arrange its dominoes). A type opts in with `dominoColorable: true`
 * (fieldElement does); defaults to false.
 */
export const isDominoColorable = (ddObject: DDObject): boolean =>
  DD_OBJECT_TYPES[ddObject.type].dominoColorable === true;

/**
 * Which form factor this DDObject's dominoes are. Falls back to the default
 * form factor for a type that declares no `dominoFormFactor`, so every caller
 * gets a real answer and none has to branch. Cast as per getDDObjectBounds.
 */
export const getDominoFormFactor = (ddObject: DDObject): FormFactorId => {
  const fn = DD_OBJECT_TYPES[ddObject.type].dominoFormFactor as
    | ((ddObject: DDObject) => FormFactorId)
    | undefined;
  return fn?.(ddObject) ?? DEFAULT_FORM_FACTOR_ID;
};

/**
 * How big this DDObject's dominoes are, from its form factor. The result is the
 * form factor registry's own size object, so it is a stable reference two calls
 * can be compared by — which is what lets the domino modeller use it as a memo
 * dependency.
 */
export const getDominoSize = (ddObject: DDObject): DominoSize =>
  getFormFactorSize(getDominoFormFactor(ddObject));

/**
 * How this DDObject's dominoes sit on their surface — standing unless its type
 * says otherwise (see `dominoOrientation` in base.ts). Cast as per
 * getDDObjectBounds.
 */
export const getDominoOrientation = (ddObject: DDObject): DominoOrientation => {
  const fn = DD_OBJECT_TYPES[ddObject.type].dominoOrientation as
    | ((ddObject: DDObject) => DominoOrientation)
    | undefined;
  return fn?.(ddObject) ?? ORIENTATION.STANDING;
};

/**
 * The flat surface this DDObject's dominoes are laid out on (see
 * `dominoSurface` in base.ts), or undefined for a type with no footprint at
 * all. A type that declares none lays them on the build plane, from the
 * lower-left corner of its bounds(), so every caller gets a real answer for any
 * element with dominoes and none has to branch. Cast as per getDDObjectBounds.
 *
 * It comes back turned with the element (see `rotation` in base.ts), so
 * everything drawn or measured on it follows the turn with no code of its own.
 */
export const getDominoSurface = (ddObject: DDObject): DominoSurface | undefined => {
  const fn = DD_OBJECT_TYPES[ddObject.type].dominoSurface as
    | ((ddObject: DDObject) => DominoSurface)
    | undefined;
  const bounds = getDDObjectBounds(ddObject);
  if (fn) return turnedWithElement(ddObject, fn(ddObject), bounds);
  if (!bounds) return undefined;
  return turnedWithElement(
    ddObject,
    {
      origin: { x: bounds.x, y: bounds.y, z: 0 },
      across: { x: 1, y: 0, z: 0 },
      up: { x: 0, y: 1, z: 0 },
      width: bounds.width,
      height: bounds.height,
    },
    bounds,
  );
};

/** A surface in the element's own frame, turned into the world with the element. */
function turnedWithElement(
  ddObject: DDObject,
  surface: DominoSurface,
  bounds: Bounds | undefined,
): DominoSurface {
  const radians = turnRadians(ddObject);
  if (radians === 0 || !bounds) return surface;
  return turnSurfaceAbout(surface, boundsMiddle(bounds), radians);
}

/**
 * The rectangle on the build plane that this DDObject takes up in the world,
 * once turned (see `rotation` in base.ts), or undefined for a type with no
 * footprint. The same as bounds() for an element that isn't turned. This is
 * what keeping an element on the build plane checks.
 */
export const getDDObjectWorldBounds = (ddObject: DDObject): Bounds | undefined => {
  const bounds = getDDObjectBounds(ddObject);
  if (!bounds) return undefined;
  if ((DD_OBJECT_TYPES[ddObject.type] as AnyDDObjectTypeDefinition).footprintIsRound) return bounds;
  return turnedBoundsOutline(bounds, turnRadians(ddObject));
};

/**
 * The position and turn of a three.js <group> that turns whatever is drawn
 * inside it with this DDObject, for drawing that isn't on its domino surface
 * (a fall wall's walls, the selection overlay). Inside the group, things are
 * drawn in the element's own unturned coordinates, as bounds() is. `rotation`
 * is three.js's turn about each axis in radians; only the vertical one is used.
 */
export const ddObjectTurnTransform = (
  ddObject: DDObject,
): { position: [number, number, number]; rotation: [number, number, number] } => {
  const radians = turnRadians(ddObject);
  const bounds = getDDObjectBounds(ddObject);
  if (radians === 0 || !bounds) return { position: [0, 0, 0], rotation: [0, 0, 0] };
  return {
    position: turnGroupPosition(boundsMiddle(bounds), radians),
    rotation: [0, 0, radians],
  };
};

/**
 * `patch`, plus whatever move keeps a turned element still where the edit
 * didn't change it. Resizing or editing an element can move the middle it
 * turns about, which would otherwise slide the whole turned element sideways.
 * With the move added, a turned element behaves as an unturned one does: the
 * edge opposite a dragged handle stays put, and a field's anchor stays put as
 * rows are added. Not needed for a plain move, which moves the middle with it.
 */
export const keepTurnedElementInPlace = (
  before: DDObject,
  patch: Partial<DDObject>,
): Partial<DDObject> => {
  const after = { ...before, ...patch } as DDObject;
  const radians = turnRadians(after);
  const boundsBefore = getDDObjectBounds(before);
  const boundsAfter = getDDObjectBounds(after);
  if (radians === 0 || !boundsBefore || !boundsAfter) return patch;
  const shift = keepInPlaceShift(boundsMiddle(boundsBefore), boundsMiddle(boundsAfter), radians);
  // Moved through the type's own setBounds, with no handle, so everything that
  // goes with the element (a field's anchor) moves too. Added even when the
  // move is nothing: a drag works out every frame from the element as it was
  // when the drag began, and the move's fields replace the last frame's.
  const move = applyDDObjectBounds(after, {
    ...boundsAfter,
    x: boundsAfter.x + shift.x,
    y: boundsAfter.y + shift.y,
  });
  return move ? ({ ...patch, ...move } as Partial<DDObject>) : patch;
};

/**
 * Whether this DDObject's dominoes lie on the build plane, inside its bounds() —
 * true for every type that declares no `dominoSurface` of its own.
 *
 * Domino coloring's Resize Field reads it: its handles go on the element's
 * footprint, which is the dominoes' own rectangle only when they lie on the
 * plane, and the camera only looks at that footprint face-on when it is
 * looking straight down. A heck wall's dominoes stand on its face instead, and
 * its size is set in its dialog. A fall wall's do stand on the build plane, but
 * are colored from the front, so its footprint is never what is being looked
 * at, and it counts as not lying on it.
 */
export const dominoesLieOnBuildPlane = (ddObject: DDObject): boolean => {
  const definition = DD_OBJECT_TYPES[ddObject.type] as AnyDDObjectTypeDefinition;
  return !definition.dominoSurface && !definition.dominoColoringPlane;
};

/**
 * The plane domino coloring looks straight at for this DDObject (see
 * `dominoColoringPlane` in base.ts): its own, or else its domino surface,
 * turned with the element either way. Cast as per getDDObjectBounds.
 */
export const getColoringPlane = (ddObject: DDObject): DominoSurface | undefined => {
  const fn = (DD_OBJECT_TYPES[ddObject.type] as AnyDDObjectTypeDefinition).dominoColoringPlane as
    | ((ddObject: DDObject) => DominoSurface)
    | undefined;
  // The domino surface comes back turned already.
  return fn ? turnedWithElement(ddObject, fn(ddObject), getDDObjectBounds(ddObject)) : getDominoSurface(ddObject);
};

/**
 * The plane a click on this DDObject lands on above its footprint (see
 * `pickPlane` in base.ts): its own, or else its coloring plane, turned with the
 * element either way. Cast as per getDDObjectBounds.
 */
export const getPickPlane = (ddObject: DDObject): DominoSurface | undefined => {
  const fn = (DD_OBJECT_TYPES[ddObject.type] as AnyDDObjectTypeDefinition).pickPlane as
    | ((ddObject: DDObject) => DominoSurface)
    | undefined;
  return fn ? turnedWithElement(ddObject, fn(ddObject), getDDObjectBounds(ddObject)) : getColoringPlane(ddObject);
};

/**
 * Whether the plane this DDObject is colored on stands up off the build plane
 * rather than lying on it: a heck wall's tilted face, or the front of a fall
 * wall. Such an element is mostly seen above its footprint in a tilted view, so
 * the Select tool lets it be clicked above its footprint too, on getPickPlane.
 */
/**
 * Whether this DDObject is colored on a plane of its own rather than on its
 * domino surface (`dominoColoringPlane` in base.ts): true for a fall wall. Its
 * dominoes are seen from the side, so in domino coloring they are measured by
 * the part of each that is seen (dominoes/visibleFaces.ts) and drawn as tiles
 * of that shape (dominoes/modeller.tsx).
 */
export const hasColoringPlaneOfItsOwn = (ddObject: DDObject): boolean =>
  !!(DD_OBJECT_TYPES[ddObject.type] as AnyDDObjectTypeDefinition).dominoColoringPlane;

export const coloringPlaneStandsOffBuildPlane = (ddObject: DDObject): boolean => {
  const definition = DD_OBJECT_TYPES[ddObject.type] as AnyDDObjectTypeDefinition;
  return !!definition.dominoColoringPlane || !!definition.dominoSurface;
};

/**
 * Whether domino coloring's arrow keys keep to this DDObject's rows and
 * columns (see `arrowKeysFollowAxes` in base.ts). False unless its type says so.
 */
export const getArrowKeysFollowAxes = (ddObject: DDObject): boolean =>
  DD_OBJECT_TYPES[ddObject.type].arrowKeysFollowAxes ?? false;

/**
 * How far this DDObject's dominoes grow while domino coloring mode's Expand
 * toggle is on, or undefined if its type declares no `dominoExpansion` or this
 * instance has no room to grow — which is also what disables the Expand button.
 * Cast as per getDDObjectBounds.
 */
export const getDominoExpansion = (ddObject: DDObject): DominoExpansion | undefined => {
  const fn = DD_OBJECT_TYPES[ddObject.type].dominoExpansion as
    | ((ddObject: DDObject) => DominoExpansion | undefined)
    | undefined;
  return fn?.(ddObject);
};

/**
 * A stable cell-id function for this DDObject, or undefined if its type
 * declares no `dominoCellId` (colors can't be preserved across a regenerate
 * for that type). Bound to this specific instance so callers just pass a
 * flat domino index. Cast as per getDDObjectBounds.
 */
export const getDominoCellId = (
  ddObject: DDObject,
): ((flatIndex: number) => number) | undefined => {
  const fn = DD_OBJECT_TYPES[ddObject.type].dominoCellId as
    | ((ddObject: DDObject, flatIndex: number) => number)
    | undefined;
  return fn ? (flatIndex: number) => fn(ddObject, flatIndex) : undefined;
};

/**
 * How this DDObject's colors are written to and read from a saved design —
 * its dimension names and its color runs — or undefined if its type declares
 * no `dominoColorStorage` (it has no colors to save). Bound to this instance,
 * so callers pass only the map and the run. See `dominoColorStorage`'s
 * contract in base.ts. Cast as per getDDObjectBounds.
 */
export const getDominoColorStorage = (
  ddObject: DDObject,
):
  | {
      dimensionNames: readonly string[];
      readColorRuns(
        colorByCell: ReadonlyDominoColorsByCell,
        visit: (dimensionsIndex: Int32Array, colors: Uint32Array, count: number) => void,
      ): void;
      writeColorRun(
        colorByCell: DominoColorsByCell,
        dimensionsIndex: ArrayLike<number>,
        colors: ArrayLike<number>,
        count: number,
      ): void;
    }
  | undefined => {
  const storage = DD_OBJECT_TYPES[ddObject.type].dominoColorStorage as
    | DDObjectTypeDefinition<DDObject>["dominoColorStorage"]
    | undefined;
  if (!storage) return undefined;
  return {
    dimensionNames: storage.dimensionNames,
    readColorRuns: (colorByCell, visit) => storage.readColorRuns(ddObject, colorByCell, visit),
    writeColorRun: (colorByCell, dimensionsIndex, colors, count) =>
      storage.writeColorRun(ddObject, colorByCell, dimensionsIndex, colors, count),
  };
};

/**
 * This DDObject's row/column-like mapping, or undefined if its type declares
 * none (it takes no part in cross-element color paste). Bound to the instance,
 * so callers just pass a flat domino index. Cast as per getDDObjectBounds.
 */
export const getDominoRowCol = (
  ddObject: DDObject,
): ((flatIndex: number) => DominoRowCol) | undefined => {
  const fn = DD_OBJECT_TYPES[ddObject.type].dominoRowCol as
    | ((ddObject: DDObject, flatIndex: number) => DominoRowCol)
    | undefined;
  return fn ? (flatIndex: number) => fn(ddObject, flatIndex) : undefined;
};

/**
 * What the build plans need from this DDObject if its dominoes don't stand in
 * a grid, or undefined for one that does (see `nonGridBuildPlan` in base.ts).
 * The functions are bound to the instance, so callers pass only a row. Cast as
 * per getDDObjectBounds.
 */
export const getNonGridBuildPlan = (
  ddObject: DDObject,
):
  | {
      rowName: string;
      rowNamePlural: string;
      numberingExplanation: string;
      batchRule: string;
      batchStartColumns(row: number): readonly number[];
    }
  | undefined => {
  const nonGrid = (DD_OBJECT_TYPES[ddObject.type] as AnyDDObjectTypeDefinition).nonGridBuildPlan as
    | DDObjectNonGridBuildPlan<DDObject>
    | undefined;
  if (!nonGrid) return undefined;
  return {
    rowName: nonGrid.rowName,
    rowNamePlural: nonGrid.rowNamePlural,
    numberingExplanation: nonGrid.numberingExplanation,
    batchRule: nonGrid.batchRule,
    batchStartColumns: (row) => nonGrid.batchStartColumns(ddObject, row),
  };
};

/**
 * What the build plans need to know about this DDObject's grid when its rows
 * count from the bottom or it is built in sections, or undefined for a type
 * numbered as a field is (see `gridBuildPlan` in base.ts). `sections` is bound
 * to the instance and asked for at once, being undefined for a type built in
 * one piece. Cast as per getDDObjectBounds.
 */
export const getGridBuildPlan = (
  ddObject: DDObject,
):
  | {
      rowsCountUp: boolean;
      numberingExplanation: string;
      sections: DDObjectGridSections | undefined;
    }
  | undefined => {
  const grid = (DD_OBJECT_TYPES[ddObject.type] as AnyDDObjectTypeDefinition).gridBuildPlan as
    | DDObjectGridBuildPlan<DDObject>
    | undefined;
  if (!grid) return undefined;
  return {
    rowsCountUp: grid.rowsCountUp,
    numberingExplanation: grid.numberingExplanation,
    sections: grid.sections?.(ddObject),
  };
};

/**
 * This DDObject's own Layout, or undefined for a type that declares none (see
 * `layoutPlan` in base.ts). Cast as per getDDObjectBounds.
 */
export const getLayoutPlan = (
  ddObject: DDObject,
  coordinates: PlanCoordinates,
): AnyElementLayout | undefined => {
  const fn = (DD_OBJECT_TYPES[ddObject.type] as AnyDDObjectTypeDefinition).layoutPlan as
    | ((ddObject: DDObject, coordinates: PlanCoordinates) => AnyElementLayout)
    | undefined;
  return fn?.(ddObject, coordinates);
};

/**
 * The distances this DDObject gives a builder to mark out, or undefined for a
 * type that gives none (see `layoutMarkings` in base.ts). Cast as per
 * getDDObjectBounds.
 */
export const getLayoutMarkings = (ddObject: DDObject): LayoutMarkings | undefined => {
  const fn = DD_OBJECT_TYPES[ddObject.type].layoutMarkings as
    | ((ddObject: DDObject) => LayoutMarkings)
    | undefined;
  return fn?.(ddObject);
};

/**
 * The inverse of getDominoRowCol for this DDObject — undefined outside its live
 * dominoes. A type declaring one of the pair should declare both; see
 * `dominoRowCol`'s contract in base.ts.
 */
export const getDominoIndexAt = (
  ddObject: DDObject,
): ((row: number, col: number) => number | undefined) | undefined => {
  const fn = DD_OBJECT_TYPES[ddObject.type].dominoIndexAt as
    | ((ddObject: DDObject, row: number, col: number) => number | undefined)
    | undefined;
  return fn ? (row: number, col: number) => fn(ddObject, row, col) : undefined;
};

/**
 * How this DDObject snaps a point onto its own grid, or undefined when its type
 * has no grid to snap to — see `snapShapePoint`'s contract in base.ts.
 * If undefined, the point is resolved to itself, so shapes can simply
 * call the function unconditionally.
 */
export const getSnapShapePoint = (
  ddObject: DDObject,
): ((x: number, y: number) => { x: number; y: number }) | undefined => {
  const fn = DD_OBJECT_TYPES[ddObject.type].snapShapePoint as
    | ((ddObject: DDObject, x: number, y: number) => { x: number; y: number })
    | undefined;
  return fn ? (x: number, y: number) => fn(ddObject, x, y) : undefined;
};

/**
 * The build-plane point this DDObject's dominoes keep their positions against,
 * or undefined when its type declares none — see `dominoLayoutAnchor`'s contract
 * in base.ts. Callers fall back to the DDObject's bounds() corner;
 * image-map/object-model.ts's imageOriginFor is the one place that does so, and
 * every consumer of the image's coordinates goes through it.
 */
export const getDominoLayoutAnchor = (
  ddObject: DDObject,
): { x: number; y: number } | undefined => {
  const fn = DD_OBJECT_TYPES[ddObject.type].dominoLayoutAnchor as
    | ((ddObject: DDObject) => { x: number; y: number })
    | undefined;
  const anchor = fn?.(ddObject);
  // Turned with the element, like its surfaces, so it stays the same point on them.
  const radians = turnRadians(ddObject);
  const bounds = getDDObjectBounds(ddObject);
  if (!anchor || radians === 0 || !bounds) return anchor;
  return turnPointAbout(anchor, boundsMiddle(bounds), radians);
};

/**
 * This type's override of how copied domino colors land on it, or undefined —
 * which is the normal case, meaning "use the generic row/col paste". Resolved
 * by dominoes/rowColPaste.ts's resolveDominoColorPaste rather than called
 * directly; nothing declares an override today.
 */
export const getPasteDominoColorsOverride = (
  ddObject: DDObject,
):
  | ((
      item: DominoColorClipboardItem,
      selection: DominoSelectionEntry,
    ) => Array<[index: number, colorId: number]> | undefined)
  | undefined => {
  const fn = DD_OBJECT_TYPES[ddObject.type].pasteDominoColors as
    | ((
        ddObject: DDObject,
        item: DominoColorClipboardItem,
        selection: DominoSelectionEntry,
      ) => Array<[index: number, colorId: number]> | undefined)
    | undefined;
  return fn ? (item, selection) => fn(ddObject, item, selection) : undefined;
};

/**
 * The store patch that makes `ddObject` occupy `bounds` (cursor move/resize), or
 * undefined if its type declares no `setBounds`, or if `bounds` was too
 * small/invalid. `handle` is the resize handle being dragged, left out for a
 * move (see `setBounds` in base.ts). Takes the instance, and casts to undo the
 * registry's type erasure, exactly like getDDObjectBounds.
 */
export const applyDDObjectBounds = (
  ddObject: DDObject,
  bounds: Bounds,
  handle?: ResizeHandleId,
): Partial<DDObject> | undefined => {
  const setBounds = DD_OBJECT_TYPES[ddObject.type].setBounds as
    | ((ddObject: DDObject, bounds: Bounds, handle?: ResizeHandleId) => Partial<DDObject> | undefined)
    | undefined;
  return setBounds?.(ddObject, bounds, handle);
};

/**
 * Which resize handles to draw round this DDObject — all eight unless its type
 * says otherwise (see `resizeHandles` in base.ts). Cast as per
 * getDDObjectBounds.
 */
export const getResizeHandles = (ddObject: DDObject): readonly ResizeHandleId[] => {
  const fn = DD_OBJECT_TYPES[ddObject.type].resizeHandles as
    | ((ddObject: DDObject) => readonly ResizeHandleId[])
    | undefined;
  return fn?.(ddObject) ?? RESIZE_HANDLES;
};

/**
 * How an element of this type is drawn onto the build plane — its preview and
 * its creation patch — or undefined if it can't be placed by a drag. See
 * `createByDrag` in base.ts. Cast as per getDDObjectBounds: indexing by a union
 * `type` otherwise intersects the per-type params down to `never`.
 */
export const getDDObjectCreateByDrag = (type: DDObjectType): DDObjectCreationByDrag<DDObject> | undefined =>
  (DD_OBJECT_TYPES[type] as AnyDDObjectTypeDefinition).createByDrag as
    | DDObjectCreationByDrag<DDObject>
    | undefined;