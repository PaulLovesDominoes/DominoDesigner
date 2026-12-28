import type { DominoExpansion } from "../object-types/base";
import {
  getColoringPlane,
  getDominoExpansion,
  getDominoOrientation,
  getDominoSize,
  getDominoSurface,
  hasColoringPlaneOfItsOwn,
  type DDObject,
} from "../object-types/registry";
import { halfExtentsOf, type DominoHalfExtents } from "./footprint";
import type { DominoData } from "./object-model";
import { visibleDominoFaces } from "./visibleFaces";

/**
 * Each domino's face as domino coloring sees it: the part of the domino the
 * camera sees when looking straight at the plane coloring is done on, as a flat
 * rectangle on that plane. A face has no height; drawing the domino as a box is
 * dominoes/modeller.tsx's business.
 *
 * Everything that works on what the user sees reads these, and not the
 * dominoes' positions and the element's footprint directly: clicking and the
 * rubber band, shapes, brushes, the arrow keys, image mapping and the printed
 * Layout. For most elements the camera looks straight down onto the dominoes'
 * domino surface, so the part it sees (a standing domino's top, a heck wall
 * domino's outward face) has the same outline as the domino's footprint, and
 * that is what their faces are (footprintFaces). An element colored on a plane
 * of its own (a fall wall, whose rows each cover the bottom of the row behind
 * them) has its dominoes seen from the side, and its faces are only the part of
 * each that is seen (visibleFaces.ts).
 *
 * A face is described the way utils/orientedRect.ts measures a footprint: a
 * center, a direction, and how far it reaches on each side in its own terms
 * (left and right along the direction, down and up across it).
 *
 * Built once and never written to afterwards, so two DominoFaces may share
 * their centers and directions arrays (facesWithRoom does).
 */
export interface DominoFaces {
  /** How many dominoes, the same as their DominoData's count. */
  count: number;
  /** Stride 2: x, y of each face's center, in mm on the coloring plane from its lower-left corner. */
  centers: Float64Array;
  /** Stride 2: each face's direction as a unit vector, as DominoData.directions. */
  directions: Float64Array;
  /** Stride 4: each face's left, right, down and up half-extents, in mm. */
  halfExtents: Float64Array;
}

/**
 * Reads face `index`'s half-extents into `into` and returns it. A loop over
 * thousands of dominoes passes the same object every time, so it allocates
 * nothing per domino.
 */
export function readFaceHalfExtents(
  faces: DominoFaces,
  index: number,
  into: DominoHalfExtents,
): DominoHalfExtents {
  const base = 4 * index;
  into.left = faces.halfExtents[base];
  into.right = faces.halfExtents[base + 1];
  into.down = faces.halfExtents[base + 2];
  into.up = faces.halfExtents[base + 3];
  return into;
}

/** A half-extents object to hand to readFaceHalfExtents, once per loop. */
export const newFaceHalfExtents = (): DominoHalfExtents => ({ left: 0, right: 0, down: 0, up: 0 });

/**
 * Faces that are each domino's own footprint, every one reaching `half` from
 * its center: what every element without a coloring plane of its own gets, so
 * domino coloring sees exactly what it saw before faces existed.
 *
 * Copied into arrays of their own (positions have a third value per domino,
 * which a face doesn't), as 64-bit numbers so the half-extents keep exactly
 * the values they were worked out as.
 */
export function footprintFaces(data: DominoData, half: DominoHalfExtents): DominoFaces {
  const count = data.count;
  const centers = new Float64Array(2 * count);
  const directions = new Float64Array(2 * count);
  const halfExtents = new Float64Array(4 * count);
  // Each domino: its center and direction as they are, and the same reach.
  for (let i = 0; i < count; i++) {
    centers[2 * i] = data.positions[3 * i];
    centers[2 * i + 1] = data.positions[3 * i + 1];
    directions[2 * i] = data.directions[2 * i];
    directions[2 * i + 1] = data.directions[2 * i + 1];
    halfExtents[4 * i] = half.left;
    halfExtents[4 * i + 1] = half.right;
    halfExtents[4 * i + 2] = half.down;
    halfExtents[4 * i + 3] = half.up;
  }
  return { count, centers, directions, halfExtents };
}

/**
 * The same faces, each grown by `room` on each side (in its own terms, as the
 * half-extents are). Shares the centers and directions, which don't change.
 */
export function facesWithRoom(faces: DominoFaces, room: DominoExpansion): DominoFaces {
  const halfExtents = new Float64Array(faces.halfExtents.length);
  // Each face: every side reaching out by that side's room.
  for (let i = 0; i < faces.count; i++) {
    halfExtents[4 * i] = faces.halfExtents[4 * i] + room.x0;
    halfExtents[4 * i + 1] = faces.halfExtents[4 * i + 1] + room.x1;
    halfExtents[4 * i + 2] = faces.halfExtents[4 * i + 2] + room.y0;
    halfExtents[4 * i + 3] = faces.halfExtents[4 * i + 3] + room.y1;
  }
  return { count: faces.count, centers: faces.centers, directions: faces.directions, halfExtents };
}

/** Whether `room` grows a face at all, in the two directions a face has. */
const addsRoom = (room: DominoExpansion | undefined): room is DominoExpansion =>
  !!room && (room.x0 !== 0 || room.x1 !== 0 || room.y0 !== 0 || room.y1 !== 0);

/** Whether two rooms grow a face by the same amounts. */
const sameRoom = (a: DominoExpansion, b: DominoExpansion) =>
  a.x0 === b.x0 && a.x1 === b.x1 && a.y0 === b.y0 && a.y1 === b.y1;

/** What is kept for one element's dominoes: see facesFor. */
interface CachedFaces {
  /** The element the faces were worked out for. */
  ddObject: DDObject;
  /** Its faces, at the domino's own size. */
  bare: DominoFaces;
  /** The same faces grown by a room, for each room asked for so far (rarely more than two). */
  grown: { room: DominoExpansion; faces: DominoFaces }[];
}

/**
 * Faces already worked out, kept with the DominoData they came from. A rubber
 * band asks for them on every frame, so they are worked out once rather than
 * per frame.
 *
 * Keyed by the DominoData object itself, which is what keeps this from going
 * stale: every element lays its dominoes out afresh, into a new DominoData,
 * whenever its layout changes, and nothing else moves them, so a DominoData's
 * positions never change once it is in use (only its colors do, and faces
 * don't depend on colors). A WeakMap holds its keys weakly: once a DominoData
 * is no longer used anywhere else, its entry here goes with it.
 *
 * The element is checked too, since the faces depend on it (its domino size,
 * and how it is colored). A store update makes a new element object whenever
 * any of its properties change, so a different object means work it out again.
 */
const facesByData = new WeakMap<DominoData, CachedFaces>();

/**
 * `ddObject`'s faces at the domino's own size: the part of each domino that is
 * seen, for an element colored on a plane of its own, and otherwise each
 * domino's footprint.
 */
function bareFacesOf(ddObject: DDObject, data: DominoData): DominoFaces {
  const size = getDominoSize(ddObject);
  const orientation = getDominoOrientation(ddObject);
  if (hasColoringPlaneOfItsOwn(ddObject)) {
    const dominoSurface = getDominoSurface(ddObject);
    const coloringPlane = getColoringPlane(ddObject);
    if (dominoSurface && coloringPlane) {
      return visibleDominoFaces(data, size, orientation, dominoSurface, coloringPlane);
    }
  }
  return footprintFaces(data, halfExtentsOf(size, undefined, orientation));
}

/** The cache entry for these dominoes, made afresh if it is missing or out of date. */
function facesFor(ddObject: DDObject, data: DominoData): CachedFaces {
  let entry = facesByData.get(data);
  if (!entry || entry.ddObject !== ddObject) {
    entry = { ddObject, bare: bareFacesOf(ddObject, data), grown: [] };
    facesByData.set(data, entry);
  }
  return entry;
}

/**
 * `ddObject`'s faces at the domino's own size, with no room round them: what the
 * arrow keys step within, and what the other two below grow from.
 */
export function dominoFaces(ddObject: DDObject, data: DominoData): DominoFaces {
  return facesFor(ddObject, data).bare;
}

/**
 * `ddObject`'s faces grown by `room`, or its bare faces when `room` adds
 * nothing. Kept, like the bare faces, so asking again on the next frame costs
 * nothing.
 */
export function dominoFacesWithRoom(
  ddObject: DDObject,
  data: DominoData,
  room: DominoExpansion | undefined,
): DominoFaces {
  const entry = facesFor(ddObject, data);
  if (!addsRoom(room)) return entry.bare;
  const kept = entry.grown.find((grown) => sameRoom(grown.room, room));
  if (kept) return kept.faces;
  const faces = facesWithRoom(entry.bare, room);
  entry.grown.push({ room: { ...room }, faces });
  return faces;
}

/**
 * How much of the coloring plane each domino owns: its face plus the room its
 * element gives it on each side (`dominoExpansion`, the same member the Expand
 * toggle uses), so for a field the shares tile the grid with no gaps. What a
 * mapping run samples off a picture, and how big a domino prints on a build
 * plan.
 *
 * Never depends on the Expand toggle, which is a view aid (see
 * dominoes/footprint.ts's dominoFootprintHalfExtents).
 */
export function dominoFootprintFaces(ddObject: DDObject, data: DominoData): DominoFaces {
  return dominoFacesWithRoom(ddObject, data, getDominoExpansion(ddObject));
}
