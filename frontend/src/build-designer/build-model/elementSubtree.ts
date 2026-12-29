/**
 * Moving single elements in and out of a build: gathering one element, with
 * everything beneath it, into a build model of its own for export, and adding a
 * file's elements to the build on screen (notes/Build Model Format.md §7).
 *
 * Pure: everything is passed in and handed back, nothing here touches a store,
 * so both halves are tested directly.
 */

import { getDDObjectWorldBounds, type DDObject } from "../object-types/registry";
import type { DDObjectId } from "../object-types/base";
import { collectSubtree } from "../object-types/ddObjectOps";
import { grownToHold, type BuildPlaneDDObject } from "../object-types/buildPlane/object-model";
import type { ReadonlyDominoColorsByCell } from "../dominoes/colorMemory";
import type { Bounds } from "../../types";
import {
  activeColorIdsForImport,
  createEmptyBuildModel,
  newDesignId,
  nextDDObjectNumberFor,
  type BuildModel,
} from "./object-model";

/**
 * One element of `buildModel`, with everything beneath it and their colors, as
 * a build model of its own whose root is that element — what Export Element
 * writes.
 *
 * The result is a new document, so its description has a new id and the
 * present time; it keeps the build's designer. Its name is the element's own,
 * since a design's name is its root element's.
 */
export function buildModelForElement(buildModel: BuildModel, elementId: DDObjectId): BuildModel {
  const subtreeIds = collectSubtree(buildModel.ddObjects, elementId);

  // The element and everything beneath it, unchanged, ids and all.
  const ddObjects: Record<DDObjectId, DDObject> = {};
  for (const id of subtreeIds) ddObjects[id] = buildModel.ddObjects[id];

  // Only those elements' colors.
  const dominoColors: Record<DDObjectId, ReadonlyDominoColorsByCell> = {};
  for (const id of subtreeIds) {
    const colorByCell = buildModel.dominoColors[id];
    if (colorByCell) dominoColors[id] = colorByCell;
  }

  const now = new Date().toISOString();
  return {
    description: {
      id: newDesignId(),
      created: now,
      updated: now,
      designer: { ...buildModel.description.designer },
    },
    ddObjects,
    rootId: elementId,
    dominoColors,
    // Never written to a file, so this only keeps the build model whole.
    activeColorIds: buildModel.activeColorIds,
  };
}

/** The part of a build that adding elements to it reads. */
export interface ElementMergeTarget {
  ddObjects: Record<DDObjectId, DDObject>;
  /** The build plane the elements are added to. */
  rootId: DDObjectId;
  /** The number the next new element's "DDO-n" id gets. */
  nextDDObjectNumber: number;
}

/** A build with elements added to it, and what undoing that needs. */
export interface ElementMergeResult {
  /** Every element of the build, the added ones included. */
  ddObjects: Record<DDObjectId, DDObject>;
  /** The build plane as it was, before the elements were added under it. */
  rootBefore: DDObject;
  /** The build plane listing the added elements, and grown if they needed room. */
  rootAfter: DDObject;
  /** Every added element under its new id, those beneath the top-level ones included. */
  addedDDObjects: DDObject[];
  /** The added elements' colors, under their new ids. */
  dominoColors: Record<DDObjectId, ReadonlyDominoColorsByCell>;
  /** The counter after the ids handed out here. */
  nextDDObjectNumber: number;
}

/**
 * Adds the elements `topLevelIds` names from `incoming` — each with everything
 * beneath it, and their colors — to the build plane of `target`.
 *
 * - **Each added element gets a new id**, numbered on from the target's counter,
 *   since the incoming file numbered its elements from DDO-1 too. Each `children`
 *   list is rewritten to the new ids.
 * - **They keep their positions**, even where they overlap what is already
 *   there; the user can move them afterwards.
 * - **The build plane grows**, never shrinks, until it holds them all.
 *
 * Colors come across unchanged: a domino's cell id is counted from its own
 * element's anchor, so only which element they are filed under changes.
 */
export function mergeElements(
  target: ElementMergeTarget,
  incoming: BuildModel,
  topLevelIds: readonly DDObjectId[],
): ElementMergeResult {
  // A new id for every incoming element being added, top-level ones and
  // everything beneath them, in the order collectSubtree visits them.
  const newIdByIncomingId = new Map<DDObjectId, DDObjectId>();
  let nextDDObjectNumber = target.nextDDObjectNumber;
  for (const topLevelId of topLevelIds) {
    for (const incomingId of collectSubtree(incoming.ddObjects, topLevelId)) {
      newIdByIncomingId.set(incomingId, `DDO-${nextDDObjectNumber}`);
      nextDDObjectNumber++;
    }
  }

  // Each incoming element copied under its new id, its children's ids
  // rewritten to match.
  const addedDDObjects: DDObject[] = [];
  for (const [incomingId, newId] of newIdByIncomingId) {
    const renumbered = { ...incoming.ddObjects[incomingId], id: newId } as DDObject;
    if ("children" in renumbered) {
      renumbered.children = renumbered.children.map((childId) => newIdByIncomingId.get(childId)!);
    }
    addedDDObjects.push(renumbered);
  }

  // The colors, filed under the new ids.
  const dominoColors: Record<DDObjectId, ReadonlyDominoColorsByCell> = {};
  for (const [incomingId, newId] of newIdByIncomingId) {
    const colorByCell = incoming.dominoColors[incomingId];
    if (colorByCell) dominoColors[newId] = colorByCell;
  }

  // The build plane lists the new top-level elements after its own, and grows
  // to hold them. Only the top-level ones are measured: anything beneath an
  // element is placed relative to it, inside it.
  const rootBefore = target.ddObjects[target.rootId] as BuildPlaneDDObject;
  const newTopLevelIds = topLevelIds.map((incomingId) => newIdByIncomingId.get(incomingId)!);
  const addedById = new Map(addedDDObjects.map((ddObject) => [ddObject.id, ddObject]));
  let rootAfter: BuildPlaneDDObject = {
    ...rootBefore,
    children: [...rootBefore.children, ...newTopLevelIds],
  };
  // The room each takes in the world, turned if it is.
  const addedRegion = unionOfBounds(newTopLevelIds.map((id) => getDDObjectWorldBounds(addedById.get(id)!)));
  if (addedRegion) rootAfter = grownToHold(rootAfter, addedRegion);

  const ddObjects: Record<DDObjectId, DDObject> = { ...target.ddObjects, [target.rootId]: rootAfter };
  for (const ddObject of addedDDObjects) ddObjects[ddObject.id] = ddObject;

  return { ddObjects, rootBefore, rootAfter, addedDDObjects, dominoColors, nextDDObjectNumber };
}

/**
 * A brand-new build holding only the elements `topLevelIds` names from
 * `incoming` (with everything beneath them) — what importing an element file
 * on the Home page makes. It starts as an empty build with a fresh id, named
 * after `incoming`'s root (the element's name, for an element file), and the
 * elements are added to it exactly as they would be to any other build, the
 * plane growing to hold them.
 */
export function newBuildModelHolding(incoming: BuildModel, topLevelIds: readonly DDObjectId[]): BuildModel {
  const emptyBuildModel = createEmptyBuildModel();
  const merged = mergeElements(
    {
      ddObjects: emptyBuildModel.ddObjects,
      rootId: emptyBuildModel.rootId,
      nextDDObjectNumber: nextDDObjectNumberFor(emptyBuildModel.ddObjects),
    },
    incoming,
    topLevelIds,
  );
  const rootId = emptyBuildModel.rootId;
  return {
    description: emptyBuildModel.description,
    ddObjects: {
      ...merged.ddObjects,
      [rootId]: { ...merged.ddObjects[rootId], name: incoming.ddObjects[incoming.rootId].name },
    },
    rootId,
    dominoColors: merged.dominoColors,
    // The colors the elements use, as for any import.
    activeColorIds: activeColorIdsForImport(merged.dominoColors),
  };
}

/**
 * The elements of `buildModel` that an import adds to a build plane: a whole
 * build's top-level elements (its build plane's children), or a single
 * element file's one element (its root).
 */
export function importedTopLevelIds(
  buildModel: Pick<BuildModel, "ddObjects" | "rootId">,
  kind: "build" | "element",
): DDObjectId[] {
  if (kind === "element") return [buildModel.rootId];
  const root = buildModel.ddObjects[buildModel.rootId];
  return "children" in root ? [...root.children] : [];
}

/** The smallest rectangle holding every one given, or undefined when none is. */
function unionOfBounds(boundsList: readonly (Bounds | undefined)[]): Bounds | undefined {
  let union: Bounds | undefined;
  for (const bounds of boundsList) {
    if (!bounds) continue;
    if (!union) {
      union = { ...bounds };
      continue;
    }
    const right = Math.max(union.x + union.width, bounds.x + bounds.width);
    const top = Math.max(union.y + union.height, bounds.y + bounds.height);
    union.x = Math.min(union.x, bounds.x);
    union.y = Math.min(union.y, bounds.y);
    union.width = right - union.x;
    union.height = top - union.y;
  }
  return union;
}
