/**
 * Resizing the build plane from one of its handles.
 *
 * The plane's lower-left corner is the origin of every position in a build, and
 * it stays at 0,0. So growing or shrinking the plane on its west or south side
 * cannot move that corner; instead the plane's far edges move, and every element
 * on it is moved the same distance the other way. On the plane, and on screen
 * (the camera is panned by the same distance), nothing appears to move but the
 * edge being dragged. Only the numbers stored for each element change.
 *
 * Pure: everything is passed in and handed back, so it is tested directly. It
 * lives here rather than in buildPlane/object-model.ts because moving an element
 * goes through the type registry, and that module is one the registry imports.
 */

import {
  applyDDObjectBounds,
  getDDObjectBounds,
  getDDObjectWorldBounds,
  type DDObject,
} from "../object-types/registry";
import { withDisplayUnit, type BuildPlaneDDObject } from "../object-types/buildPlane/object-model";
import type { Bounds } from "../../types";

/** The smallest a plane with nothing on it may be dragged down to, in mm on each side. */
export const MIN_EMPTY_BUILD_PLANE_MM = 10;

export interface BuildPlaneResize {
  /** The plane at its new size. */
  plane: BuildPlaneDDObject;
  /**
   * Every top-level element moved by `shift`, as new objects. Empty when the
   * shift is zero — east and north drags move nothing.
   */
  movedChildren: DDObject[];
  /** How far everything moved in the build's own coordinates, in mm. */
  shift: { x: number; y: number };
}

/**
 * The smallest rectangle that holds every one of `children`, in the plane's
 * coordinates, or null when there are none (or none has a footprint).
 */
export function childrenExtent(children: readonly DDObject[]): Bounds | null {
  let left = Infinity;
  let bottom = Infinity;
  let right = -Infinity;
  let top = -Infinity;
  // Widen the rectangle to take in each child's footprint, as turned.
  for (const child of children) {
    const childBounds = getDDObjectWorldBounds(child);
    if (!childBounds) continue;
    left = Math.min(left, childBounds.x);
    bottom = Math.min(bottom, childBounds.y);
    right = Math.max(right, childBounds.x + childBounds.width);
    top = Math.max(top, childBounds.y + childBounds.height);
  }
  if (left === Infinity) return null;
  return { x: left, y: bottom, width: right - left, height: top - bottom };
}

/**
 * The rectangle a drag asked for, made into one the plane may take: widened as
 * needed to hold every element (a plane can't be shrunk through one), and never
 * smaller than MIN_EMPTY_BUILD_PLANE_MM when there are no elements.
 *
 * `requested` is in the plane's present coordinates, so a drag out past the
 * west or south edge gives a negative x or y.
 */
export function allowedBuildPlaneRect(requested: Bounds, children: readonly DDObject[]): Bounds {
  let left = requested.x;
  let bottom = requested.y;
  let right = requested.x + requested.width;
  let top = requested.y + requested.height;

  const extent = childrenExtent(children);
  if (extent) {
    // Never cut through an element.
    left = Math.min(left, extent.x);
    bottom = Math.min(bottom, extent.y);
    right = Math.max(right, extent.x + extent.width);
    top = Math.max(top, extent.y + extent.height);
  } else {
    // Nothing on it: just keep it from collapsing. Whichever edge was dragged
    // inwards is the one that stops.
    if (right - left < MIN_EMPTY_BUILD_PLANE_MM) {
      if (requested.x !== 0) left = right - MIN_EMPTY_BUILD_PLANE_MM;
      else right = left + MIN_EMPTY_BUILD_PLANE_MM;
    }
    if (top - bottom < MIN_EMPTY_BUILD_PLANE_MM) {
      if (requested.y !== 0) bottom = top - MIN_EMPTY_BUILD_PLANE_MM;
      else top = bottom + MIN_EMPTY_BUILD_PLANE_MM;
    }
  }
  return { x: left, y: bottom, width: right - left, height: top - bottom };
}

/**
 * The plane resized to `requested` (first made allowable by
 * allowedBuildPlaneRect), with its corner kept at 0,0 by moving every
 * top-level element the other way.
 *
 * Each element moves through its type's own setBounds with its size unchanged,
 * the same route a drag on the canvas takes. For a field that moves its anchor
 * along with it, which is what keeps its colors and its picture attached: both
 * are stored relative to the anchor.
 */
export function resizedBuildPlane(
  plane: BuildPlaneDDObject,
  children: readonly DDObject[],
  requested: Bounds,
): BuildPlaneResize {
  const allowed = allowedBuildPlaneRect(requested, children);
  // Where the new lower-left corner is, measured from the old one, is how far
  // everything has to move to put that corner back at 0,0. Written as a
  // subtraction rather than `-allowed.x` because negating 0 gives -0, a
  // separate value in JavaScript that would then turn up in undo history.
  const shift = { x: 0 - allowed.x, y: 0 - allowed.y };

  const resized = { ...plane, width: allowed.width, height: allowed.height };
  // The size shown in Properties, worked out again from the new size in mm, as
  // grownToHold does: a dragged size is not one the user typed.
  const newPlane = { ...resized, ...withDisplayUnit(resized, plane.displayUnit) };

  const movedChildren: DDObject[] = [];
  if (shift.x !== 0 || shift.y !== 0) {
    // Move each element by the shift, keeping its size.
    for (const child of children) {
      const childBounds = getDDObjectBounds(child);
      if (!childBounds) continue;
      const patch = applyDDObjectBounds(child, {
        ...childBounds,
        x: childBounds.x + shift.x,
        y: childBounds.y + shift.y,
      });
      if (patch) movedChildren.push({ ...child, ...patch } as DDObject);
    }
  }

  return { plane: newPlane, movedChildren, shift };
}
