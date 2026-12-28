import {
  getColoringPlane,
  getDominoLayoutAnchor,
  getDominoOrientation,
  getDominoSize,
  hasColoringPlaneOfItsOwn,
} from "../../object-types/registry";
import type { DDObject } from "../../object-types/registry";
import type { DominoSurface } from "../../object-types/base";
import type { Bounds } from "../../../types";
import { coloringTileDepth, orientedDominoSize } from "../../dominoes/object-model";
import { worldToSurface } from "../../dominoes/surfaceTransform";

/**
 * A picture laid over a domino element's grid, so its colors can be mapped onto
 * the dominoes. One per DDObject at most.
 */

/** Whether the picture draws over every domino, or only over the unpainted ones. */
export type ImageMapLayer = "above" | "below";

export interface DominoImageMap {
  /** The decoded file as a data URL. Pictures are not saved with a build, so this lives only for the session. */
  src: string;
  /**
   * Which decoded picture in assetStore.ts this record draws.
   *
   * The asset store is keyed by the picture rather than by the element, and this
   * is the key. It has to be, because loading a replacement is undoable: keyed
   * by element there is room for only one decoded picture per element, so
   * replacing A with B would throw A's pixels away and undoing back to A would
   * find nothing to draw.
   */
  assetId: string;
  /** For display in the panel. */
  fileName: string;
  /** The file's own pixel dimensions, which fix the aspect ratio a corner drag preserves. */
  naturalWidth: number;
  naturalHeight: number;

  /**
   * The picture's rectangle in mm, on the plane the element is colored on (the
   * build plane for a field, the face of a heck wall, the front of a fall
   * wall), relative to the element's
   * domino layout anchor — NOT to its position or its boundary box. See
   * `dominoLayoutAnchor` in object-types/base.ts for why; the short version is
   * that resizing a field from its west or south edge moves the box while the
   * dominoes stay put, and the picture has to stay with the dominoes.
   *
   * x/y is the lower-left corner. Negative values and values past the element
   * are entirely normal — the picture may hang off the element and off the
   * build plane both.
   */
  x: number;
  y: number;
  width: number;
  height: number;

  /** 0 (invisible) to 1 (solid). */
  opacity: number;
  /** The show/hide checkbox. Independent of opacity, so hiding doesn't lose the setting. */
  visible: boolean;
  layer: ImageMapLayer;
}

/**
 * Whether two records describe the same picture in the same place, so a commit
 * point can drop a change that didn't change anything.
 *
 * Deliberately not ddObjectOps.ts's ddObjectsEqual, which compares by turning
 * both sides into JSON text. That is fine for a DDObject, which is a handful of
 * numbers, and quietly terrible here: `src` is a base64 copy of the original
 * file, often several megabytes, and a drag ends every time the user lets go of
 * the mouse.
 *
 * The cheap fields are compared first so `src` is only reached once everything
 * else matches — and at that point the two are nearly always the *same string in
 * memory* (updateImageMap builds the new record by copying the old one), which
 * JavaScript settles by comparing references rather than characters.
 */
export function imageMapRecordsEqual(
  a: DominoImageMap | null,
  b: DominoImageMap | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height &&
    a.opacity === b.opacity &&
    a.visible === b.visible &&
    a.layer === b.layer &&
    a.assetId === b.assetId &&
    a.fileName === b.fileName &&
    a.naturalWidth === b.naturalWidth &&
    a.naturalHeight === b.naturalHeight &&
    a.src === b.src
  );
}

// ── Z layering ────────────────────────────────────────────────────────────────
//
// Every z here is a height off the element's domino surface. A domino's base
// sits at z = 0 and its top at its height: its length when it stands, its
// thickness when it lies flat, as a heck wall's do. The camera looks straight
// at the surface, so where the picture sits in z decides nothing about how big
// it looks — only what hides what.
//
// "above" is easy: put it over the tallest thing there is.
//
// "below" is the interesting one. It has to sit under painted dominoes and over
// unpainted ones, and every domino is exactly the same height, so there is no
// height that does both. The answer is to squash the unpainted ones (see
// underlay.ts): they draw at the same size seen face-on, since the camera is
// orthographic and looks straight at the surface, so the only thing that
// changes is which of them the picture covers.
//
// Every height here is worked out from the edited element's own domino height,
// since a picture is only ever laid over one element and a K-Plank stands many
// times taller than a Micro. The gaps are a fixed fraction of that height for the
// same reason: a fixed number of millimetres would be lost against the one and
// swallow the other whole.

/** How far a picture "above" clears the tops, and how far under a "below" picture an unpainted top sits. */
const IMAGE_Z_GAP_FRACTION = 1 / 24;

/**
 * How far the edited element's dominoes reach out of the plane it is colored
 * on: the height every z below is worked out from. For an element colored on a
 * plane of its own (a fall wall) that is the depth of the tiles its dominoes
 * are drawn as in domino coloring.
 */
export const dominoHeightOffSurface = (ddObject: DDObject) =>
  hasColoringPlaneOfItsOwn(ddObject)
    ? coloringTileDepth(getDominoSize(ddObject))
    : orientedDominoSize(getDominoSize(ddObject), getDominoOrientation(ddObject)).up;

/** Where the picture sits with layer "above" — clear of every domino. */
const imageAboveZ = (dominoHeight: number) => dominoHeight * (1 + IMAGE_Z_GAP_FRACTION);

/** Where the picture sits with layer "below" — under a full-height domino's top. */
const imageBelowZ = (dominoHeight: number) => dominoHeight / 2;

/**
 * The top an unpainted domino is squashed to while a "below" picture is showing.
 * A little under the picture, so the picture is unambiguously in front of it.
 */
export const unpaintedTopZ = (dominoHeight: number) =>
  imageBelowZ(dominoHeight) - dominoHeight * IMAGE_Z_GAP_FRACTION;

/** The z a picture draws at for a given layer, over dominoes of this height. */
export const imageLayerZ = (layer: ImageMapLayer, dominoHeight: number) =>
  layer === "above" ? imageAboveZ(dominoHeight) : imageBelowZ(dominoHeight);

// ── Placement ─────────────────────────────────────────────────────────────────

/** Smallest width or height (mm) a resize may leave, so the rectangle can't invert. */
export const MIN_IMAGE_MM = 1;

/**
 * The point `ddObject`'s image coordinates are measured from, in its coloring
 * plane's own coordinates (the registry's getColoringPlane: its domino surface,
 * or the front of a fall wall), measured from the plane's lower-left corner.
 *
 * The one answer every consumer reads — the modeller that draws the picture, the
 * tool that drags it and the mapping run that samples it. If those three
 * disagreed about the origin, the picture the user lines up would not be the
 * picture that gets sampled.
 *
 * Falls back to the surface's own corner, (0, 0), for a type that declares no
 * layout anchor, which is the right answer for a type whose box and grid are the
 * same thing. Returns undefined only when the type has no footprint at all, in
 * which case there is nowhere to put a picture.
 */
export function imageOriginFor(ddObject: DDObject): { x: number; y: number } | undefined {
  const surface = getColoringPlane(ddObject);
  if (!surface) return undefined;
  const anchor = getDominoLayoutAnchor(ddObject);
  // An anchor is a point on the build plane (see dominoLayoutAnchor in base.ts).
  return anchor ? worldToSurface(surface, { x: anchor.x, y: anchor.y, z: 0 }) : { x: 0, y: 0 };
}

/** The picture's rectangle in the surface's own coordinates. */
export function imageSurfaceRect(
  image: DominoImageMap,
  origin: { x: number; y: number },
): Bounds {
  return {
    x: origin.x + image.x,
    y: origin.y + image.y,
    width: image.width,
    height: image.height,
  };
}

/**
 * Where a newly loaded picture goes: scaled to *cover* the element's domino
 * surface — big enough to reach both edges, so every domino has picture over
 * it — and centered, which leaves it overhanging on whichever axis is the looser
 * fit. For an element on the build plane the surface is its boundary box.
 *
 * Returned in anchor-relative mm, ready to store.
 */
export function coverPlacement(
  surface: Pick<DominoSurface, "width" | "height">,
  origin: { x: number; y: number },
  naturalWidth: number,
  naturalHeight: number,
): { x: number; y: number; width: number; height: number } {
  const scale = Math.max(surface.width / naturalWidth, surface.height / naturalHeight);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  // The surface runs from (0, 0) to (width, height) in its own coordinates, so
  // centering on it and then measuring from the origin is one subtraction.
  return {
    x: -origin.x + (surface.width - width) / 2,
    y: -origin.y + (surface.height - height) / 2,
    width,
    height,
  };
}