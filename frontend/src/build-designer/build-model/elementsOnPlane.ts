/**
 * Keeping every element on the build plane through a Properties edit.
 *
 * Creating, moving and resizing on the canvas each refuse a result off the
 * plane (build-designer/CLAUDE.md). The Properties dialog can't refuse an edit
 * the same way, because it writes every keystroke straight to the store so the
 * canvas can preview it. It asks this instead, and keeps Save off while the
 * answer is not zero.
 *
 * Pure apart from the registry lookups, so it is tested directly. It lives here
 * rather than beside rectLiesWithin because canvas/resizeHandles.ts is a module
 * the registry imports, and this one needs the registry.
 */

import { getDDObjectBounds, getDDObjectWorldBounds, type DDObject } from "../object-types/registry";
import type { DDObjectId } from "../object-types/base";
import type { BuildPlaneDDObject } from "../object-types/buildPlane/object-model";
import { rectLiesWithin } from "../canvas/resizeHandles";

/**
 * How many elements an edit has taken off the build plane: elements that lay
 * wholly on it before the edit and no longer do.
 *
 * `editedId` is the element being edited and `editedBefore` that element as it
 * was when the dialog opened. Editing the build plane itself can strand any
 * element (by shrinking it); editing an element can strand only that one.
 *
 * An element already off the plane before the edit isn't counted, so one from
 * a build made before elements were kept on the plane can still be edited (a
 * name, say) without first being moved.
 */
export function countElementsEditTookOffPlane(
  ddObjects: Readonly<Record<DDObjectId, DDObject>>,
  rootId: DDObjectId,
  editedId: DDObjectId,
  editedBefore: DDObject,
): number {
  const plane = ddObjects[rootId] as BuildPlaneDDObject | undefined;
  if (!plane) return 0;
  const planeNow = getDDObjectBounds(plane);
  // The plane as it was when the dialog opened: the snapshot when the plane is
  // the thing being edited, and otherwise the same as now.
  const planeBefore = editedId === rootId ? getDDObjectBounds(editedBefore) : planeNow;
  if (!planeNow || !planeBefore) return 0;

  let strandedCount = 0;
  // Each element on the plane, compared before the edit and now. Only the
  // edited element can differ between the two.
  for (const childId of plane.children) {
    const elementNow = ddObjects[childId];
    if (!elementNow) continue;
    const elementBefore = childId === editedId ? editedBefore : elementNow;
    // The room each takes in the world, which is larger for a turned element.
    const boundsNow = getDDObjectWorldBounds(elementNow);
    const boundsBefore = getDDObjectWorldBounds(elementBefore);
    // An element with no footprint can't leave the plane.
    if (!boundsNow || !boundsBefore) continue;
    if (rectLiesWithin(boundsBefore, planeBefore) && !rectLiesWithin(boundsNow, planeNow)) {
      strandedCount += 1;
    }
  }
  return strandedCount;
}
