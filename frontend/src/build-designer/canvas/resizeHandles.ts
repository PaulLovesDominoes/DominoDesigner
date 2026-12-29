import type { Bounds } from "@/types";

/**
 * The eight resize grips around a rectangle on the build plane: where each one
 * sits, what cursor it shows, and the rectangle a drag on one produces.
 *
 * Shared by SelectionTool (which resizes an element and the build plane),
 * domino coloring's FieldResizeTool, and image-map's ImageTransformTool (which
 * resizes an overlaid picture, with rules of its own). Pure geometry over a
 * rectangle — neither what is being resized nor how the drag is applied belongs
 * here.
 */

export type ResizeHandleId = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export const RESIZE_HANDLES: ResizeHandleId[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

/** True for the four corner grips, which drive two edges rather than one. */
export const isCornerHandle = (id: ResizeHandleId) => id.length === 2;

/** center of a handle, in build-plane mm. */
export function handlePos(b: Bounds, id: ResizeHandleId): [number, number] {
  const left = b.x, right = b.x + b.width, bottom = b.y, top = b.y + b.height;
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  switch (id) {
    case "n": return [cx, top];
    case "s": return [cx, bottom];
    case "e": return [right, cy];
    case "w": return [left, cy];
    case "ne": return [right, top];
    case "nw": return [left, top];
    case "se": return [right, bottom];
    case "sw": return [left, bottom];
  }
}

/**
 * Smallest gap (mm) a resize may leave between the dragged edge and its fixed
 * opposite, so a rectangle can't turn inside out. Sizes too small for even one
 * domino are refused by the element type's own setBounds anyway; this just
 * keeps the geometry sane mid-drag.
 */
export const MIN_RESIZE_MM = 1;

const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), Math.max(low, high));

/**
 * The rectangle after dragging `handle` by (dx, dy) mm, kept inside `limits`.
 * Omit `limits` for no limit.
 */
export function resizeRect(
  original: Bounds,
  handle: ResizeHandleId,
  dx: number,
  dy: number,
  limits?: Bounds,
): Bounds {
  const limitLeft = limits ? limits.x : -Infinity;
  const limitRight = limits ? limits.x + limits.width : Infinity;
  const limitBottom = limits ? limits.y : -Infinity;
  const limitTop = limits ? limits.y + limits.height : Infinity;
  let left = original.x;
  let right = original.x + original.width;
  let bottom = original.y;
  let top = original.y + original.height;

  // A handle drives at most one of {left, right} and one of {bottom, top}, so
  // the clamps below never refer to an edge this same handle also moved.
  if (handle.includes("w")) left = clamp(original.x + dx, limitLeft, right - MIN_RESIZE_MM);
  if (handle.includes("e")) right = clamp(original.x + original.width + dx, left + MIN_RESIZE_MM, limitRight);
  if (handle.includes("s")) bottom = clamp(original.y + dy, limitBottom, top - MIN_RESIZE_MM);
  if (handle.includes("n")) top = clamp(original.y + original.height + dy, bottom + MIN_RESIZE_MM, limitTop);

  return { x: left, y: bottom, width: right - left, height: top - bottom };
}

/**
 * Slack for deciding that one rectangle lies inside another, for an edge that
 * lands on the other's edge by arithmetic rather than exactly.
 */
const WITHIN_EPS = 1e-6;

/**
 * Whether `inner` lies wholly inside `outer`. The tools that create, move and
 * resize elements use it to keep every element on the build plane: clamping
 * the dragged edge does that for a rectangle, but not for a shape that grows
 * the same way all round, such as a circle, whichever handle is dragged.
 */
export function rectLiesWithin(inner: Bounds, outer: Bounds): boolean {
  return (
    inner.x >= outer.x - WITHIN_EPS &&
    inner.y >= outer.y - WITHIN_EPS &&
    inner.x + inner.width <= outer.x + outer.width + WITHIN_EPS &&
    inner.y + inner.height <= outer.y + outer.height + WITHIN_EPS
  );
}

/** The rectangle moved whole by (dx, dy) mm, kept inside `limits`. */
export function moveRect(original: Bounds, dx: number, dy: number, limits: Bounds): Bounds {
  const limitRight = limits.x + limits.width;
  const limitTop = limits.y + limits.height;
  return {
    x: clamp(original.x + dx, limits.x, limitRight - original.width),
    y: clamp(original.y + dy, limits.y, limitTop - original.height),
    width: original.width,
    height: original.height,
  };
}

/** Which way each handle points from the middle, in degrees counterclockwise from east. */
const HANDLE_DIRECTION_DEGREES: Record<ResizeHandleId, number> = {
  e: 0, ne: 45, n: 90, nw: 135, w: 180, sw: 225, s: 270, se: 315,
};

/**
 * The cursor for a handle on a rectangle turned by `turnDegrees`
 * counterclockwise: the resize arrow nearest the way the turned handle points.
 * The view is top-down with +Y up on screen, so a bottom-left/top-right
 * diagonal is nesw and a top-left/bottom-right diagonal is nwse.
 */
export function cursorFor(id: ResizeHandleId, turnDegrees = 0): string {
  const degrees = HANDLE_DIRECTION_DEGREES[id] + turnDegrees;
  // The nearest of the four arrow directions; each arrow points both ways.
  const eighth = ((Math.round(degrees / 45) % 4) + 4) % 4;
  return ["ew-resize", "nesw-resize", "ns-resize", "nwse-resize"][eighth];
}