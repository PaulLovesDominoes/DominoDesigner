/**
 * Where an element came from: credit for the person who made it, as elements
 * pass from one builder's build to another's (notes/Build Model Format.md §7).
 * Unverified, like the designer's name it records.
 *
 * **An element with no origin was made here, by the user.** That is the one
 * rule the rest follows from:
 * - **An export stamps every element without an origin** with one naming the
 *   build it is exported from and Your Name (buildModelForExport). Only in the
 *   file: the build in the app keeps none, so changing Your Name later changes
 *   it for all of them.
 * - **An import keeps every origin an element arrives with**, and stamps one
 *   only on an element from a file written before origins existed
 *   (withOriginsFromFile).
 * - **An origin is never overwritten**, so it always names the first build an
 *   element was made in, and its maker. Editing the element doesn't clear it.
 *
 * Each element carries its own credit, apart from the build's designer, who is
 * credited for the build as a whole. So an element the user adds to someone
 * else's build is credited to the user.
 */

import type { DDObject } from "../object-types/registry";
import type { DDObjectId } from "../object-types/base";
import type { BuildModel } from "./object-model";

/**
 * A small structured record rather than a sentence, so a future server can
 * follow it back to the source design, and the words shown can change without
 * rewriting files.
 */
export interface ElementOrigin {
  /** The build the element was made in. */
  designId: string;
  /** The element's local id in that build. */
  elementId: DDObjectId;
  /** The element's name there. */
  elementName: string;
  /** That build's name. */
  buildName: string;
  /** Who made the element; empty when the file it came from didn't say. */
  designer: string;
  /**
   * When that build last changed at the time the element was copied out of it,
   * as an ISO-8601 date and time: which version of the build it came from.
   */
  date: string;
}

/**
 * The copy of `buildModel` that goes into an exported file, whether a whole
 * build or (cut out of this afterwards by buildModelForElement) a single
 * element. It fills in the two things the app leaves empty to mean "the
 * user's own":
 * - **an empty designer name becomes `yourName`.** A build of the user's own
 *   keeps an empty name in the app (see DesignDescription's `designer`);
 * - **every element without an origin is given one**, naming this build and
 *   `yourName`, since an element without one was made here by the user. The
 *   build plane at the root is left out: it is the build, not an element of it.
 *
 * `buildModel` itself is left unchanged.
 */
export function buildModelForExport(buildModel: BuildModel, yourName: string): BuildModel {
  const { description } = buildModel;
  return {
    ...buildModel,
    description: {
      ...description,
      designer: { providedName: description.designer.providedName || yourName },
    },
    ddObjects: withMissingOriginsStamped(buildModel, yourName),
  };
}

/**
 * A design just read from a file, with an origin on every element: the one it
 * arrived with, or for an element from a file written before origins existed,
 * one made from the file's own description. Such a file credits nobody, so the
 * designer is whatever its description gives, usually nothing.
 *
 * A build file's root, its build plane, is left out; an element file's root is
 * the element itself, and is stamped like any other.
 */
export function withOriginsFromFile(buildModel: BuildModel, kind: "build" | "element"): BuildModel {
  return {
    ...buildModel,
    ddObjects: withMissingOriginsStamped(
      buildModel,
      buildModel.description.designer.providedName,
      kind === "element",
    ),
  };
}

/**
 * `buildModel`'s elements, each one without an origin given one naming that
 * build and `designer`. The root is stamped only when `includeRoot` says so.
 */
function withMissingOriginsStamped(
  buildModel: BuildModel,
  designer: string,
  includeRoot = false,
): Record<DDObjectId, DDObject> {
  const { description, rootId } = buildModel;
  const buildName = buildModel.ddObjects[rootId].name;
  const ddObjects: Record<DDObjectId, DDObject> = {};
  // Each element, given an origin only if it has none and isn't a root left out.
  for (const [id, ddObject] of Object.entries(buildModel.ddObjects)) {
    const leftOut = ddObject.origin !== undefined || (id === rootId && !includeRoot);
    ddObjects[id] = leftOut
      ? ddObject
      : {
          ...ddObject,
          origin: {
            designId: description.id,
            elementId: id,
            elementName: ddObject.name,
            buildName,
            designer,
            date: description.updated,
          },
        };
  }
  return ddObjects;
}

/**
 * An origin as one line for the Properties dialog, e.g.
 * From “Spiral” in “Maryland Domino Day” by PaulLovesDominoes, 3 Dec 2026.
 * A part the origin doesn't record — the build's name, the designer, a date
 * that can't be read — is left out of the sentence rather than shown empty.
 */
export function describeElementOrigin(origin: ElementOrigin): string {
  let sentence = `From “${origin.elementName}”`;
  if (origin.buildName) sentence += ` in “${origin.buildName}”`;
  if (origin.designer) sentence += ` by ${origin.designer}`;
  const date = new Date(origin.date);
  if (!Number.isNaN(date.getTime())) {
    sentence += `, ${date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
  }
  return sentence;
}
