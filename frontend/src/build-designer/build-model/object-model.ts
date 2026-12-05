import { createDDObject, type DDObject } from "../object-types/registry";
import type { DDObjectId } from "../object-types/base";
import type { ReadonlyDominoColorsByCell } from "../dominoes/colorMemory";

/**
 * Who and what a design is, as opposed to what is in it — the spec's
 * `description` (notes/Build Model Format.md, §4.2). The spec's `software`
 * member is deliberately absent: it records the program that *wrote* a file, so
 * it is stamped on at write time rather than carried around in the app.
 */
export interface DesignDescription {
  /**
   * The design's global id. Never changes, not even when the design is renamed,
   * which is what lets a link or another document point at it.
   */
  id: string;
  /** The name the user gave the design. */
  name: string;
  /** When the design was first created, as an ISO-8601 date and time. */
  created: string;
  /**
   * When the design last changed, in the same form. Nothing keeps this up to
   * date yet; saving to browser storage will be the first thing that does.
   */
  updated: string;
  /** Who made it. `providedName` is whatever the designer typed — unverified. */
  designer: { providedName: string };
}

/**
 * Everything a design *is*, gathered into one value: what reading the design
 * out of the app produces, and what loading one in consumes. Anything not here
 * is view state — how the design is being looked at — and loading a design
 * resets it (see appStoreSlice.ts's KEPT_ACROSS_DESIGN_LOAD for the few
 * exceptions, and this folder's CLAUDE.md for the rule behind them).
 *
 * This is the app's own in-memory form, not the file format. Turning it into a
 * file — `dd:` type names, hex without its `#`, hidden dominoes as -1, a
 * palette, run-encoded colors — happens at the file boundary, which is a
 * separate step.
 */
export interface BuildModel {
  description: DesignDescription;
  /** The element hierarchy, flat, keyed by id — the same shape the store holds. */
  ddObjects: Record<DDObjectId, DDObject>;
  /** The element at the top of the tree: a build plane, for a whole build. */
  rootId: DDObjectId;
  /**
   * The colors of each element's dominoes: element id -> that element's color
   * map, in the shared `DominoColorsByCell` form (dominoes/colorMemory.ts says
   * what the map holds and who owns what).
   *
   * A color id is **this app's own inventory number**, with the hidden flag
   * (`HIDDEN_COLOR_FLAG`) still added on top of it for a hidden domino. A design
   * arriving from a file must already have been translated into these numbers
   * before it is loaded; this type knows nothing about palettes.
   *
   * The keys are cell ids, which only the element's own type can interpret. Code
   * that writes or reads a file therefore never touches them directly: it goes
   * through the type's color runs, via `getDominoColorStorage` (registry.ts).
   *
   * Only elements with at least one painted domino appear. The map may also
   * hold cells outside the element's current size: color memory keeps those so
   * that shrinking an element and growing it back restores its colors. Reading
   * the colors as runs leaves those out, so they are not saved.
   */
  dominoColors: Record<DDObjectId, ReadonlyDominoColorsByCell>;
}

/** The name a new design starts with, until the user gives it one. */
export const DEFAULT_DESIGN_NAME = "Untitled design";

// The spec allows 10–12 characters; the longest is used, since the id is also
// what keeps an unlisted share link from being guessed.
const DESIGN_ID_LENGTH = 12;
const DESIGN_ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/**
 * A new global id for a design: random lowercase letters and digits.
 *
 * The random bytes come from `crypto.getRandomValues`, the browser's
 * cryptographic random number source, rather than `Math.random`, whose output
 * can be predicted. Each byte is mapped onto the alphabet with `%`, which
 * favours the first few characters very slightly (a byte's 256 values don't
 * divide evenly by the alphabet's length)
 * — far too little to matter for an id this long.
 */
export function newDesignId(): string {
  const bytes = new Uint8Array(DESIGN_ID_LENGTH);
  crypto.getRandomValues(bytes);
  let id = "";
  for (const byte of bytes) id += DESIGN_ID_ALPHABET[byte % DESIGN_ID_ALPHABET.length];
  return id;
}

/**
 * The number the next new element's "DDO-n" id gets: one more than the highest
 * already in `ddObjects`.
 *
 * The build model does not carry this counter — the spec dropped it — so
 * it is worked out whenever a design is loaded. A consequence the spec accepts:
 * deleting the highest-numbered element and loading the design again hands its
 * number out a second time. Ids that don't follow the "DDO-n" pattern are
 * ignored.
 */
export function nextDDObjectNumberFor(ddObjects: Record<DDObjectId, DDObject>): number {
  let highest = 0;
  for (const id of Object.keys(ddObjects)) {
    const match = /^DDO-(\d+)$/.exec(id);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return highest + 1;
}

/**
 * A brand-new, empty design: a single build plane (DDO-1) with nothing on it,
 * no colors, and a description with a fresh id. What the app starts with, and
 * what "new design" loads.
 */
export function createEmptyBuildModel(): BuildModel {
  const root = createDDObject("buildPlane", "DDO-1");
  const now = new Date().toISOString();
  return {
    description: {
      id: newDesignId(),
      name: DEFAULT_DESIGN_NAME,
      created: now,
      updated: now,
      designer: { providedName: "" },
    },
    ddObjects: { [root.id]: root },
    rootId: root.id,
    dominoColors: {},
  };
}
