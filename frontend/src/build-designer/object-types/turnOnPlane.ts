import type { DominoSurface, WorldVector } from "./base";
import type { Bounds } from "../../types";

/**
 * Turning an element on the build plane, about the middle of its bounds().
 *
 * An element's `rotation` is in degrees, clockwise seen from above (as on
 * screen), and absent means 0. Its bounds() stay its own unturned rectangle, so
 * every type's geometry works as if it were not turned; the registry turns the
 * results into the world with these helpers. Pure, and imports only types.
 *
 * Inside these helpers, and in three.js, angles run counterclockwise, the usual
 * way in maths. turnDegreesCounterclockwise is the one place the stored
 * clockwise angle is turned round.
 */

/** The angle the rotate handle snaps to every multiple of while Shift is held, in degrees. */
export const ROTATION_SNAP_DEGREES = 15;

/** An element's turn in degrees counterclockwise, the way the maths below measures it. */
export const turnDegreesCounterclockwise = (ddObject: { rotation?: number }): number =>
  -(ddObject.rotation ?? 0);

/** An element's turn in radians, counterclockwise seen from above. */
export const turnRadians = (ddObject: { rotation?: number }): number =>
  (turnDegreesCounterclockwise(ddObject) * Math.PI) / 180;

/**
 * An angle in degrees as an element's `rotation` keeps it: as typed, less any
 * whole turns, so it stays between -360 and 360; or undefined for no turn at
 * all, which is how an unturned element stores it.
 */
export function storedRotation(degrees: number): number | undefined {
  // JavaScript's % keeps the sign, so -375 becomes -15.
  const lessWholeTurns = degrees % 360;
  return lessWholeTurns === 0 ? undefined : lessWholeTurns;
}

/**
 * The same turn as `degrees`, given as more than -180 and up to 180: what the
 * rotate handle shows, so a drag round past halfway reads as the shorter way
 * back rather than climbing towards 360.
 */
export function rotationWithinHalfTurn(degrees: number): number {
  const wrapped = ((((degrees + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 ? 180 : wrapped;
}

/** The middle of a rectangle, which an element turns about. */
export const boundsMiddle = (bounds: Bounds): { x: number; y: number } => ({
  x: bounds.x + bounds.width / 2,
  y: bounds.y + bounds.height / 2,
});

/** A point turned by `radians` about `pivot`, counterclockwise seen from above. */
export function turnPointAbout(
  point: { x: number; y: number },
  pivot: { x: number; y: number },
  radians: number,
): { x: number; y: number } {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = point.x - pivot.x;
  const dy = point.y - pivot.y;
  return { x: pivot.x + dx * cos - dy * sin, y: pivot.y + dx * sin + dy * cos };
}

/** A direction turned by `radians` about the vertical. Its height is unchanged. */
export function turnDirection(direction: WorldVector, radians: number): WorldVector {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return {
    x: direction.x * cos - direction.y * sin,
    y: direction.x * sin + direction.y * cos,
    z: direction.z,
  };
}

/**
 * A surface turned by `radians` about the vertical line through `pivot`: its
 * corner carried round, and its two directions turned with it.
 */
export function turnSurfaceAbout(
  surface: DominoSurface,
  pivot: { x: number; y: number },
  radians: number,
): DominoSurface {
  if (radians === 0) return surface;
  const corner = turnPointAbout(surface.origin, pivot, radians);
  return {
    origin: { x: corner.x, y: corner.y, z: surface.origin.z },
    across: turnDirection(surface.across, radians),
    up: turnDirection(surface.up, radians),
    width: surface.width,
    height: surface.height,
  };
}

/** The axis-aligned rectangle round `bounds` turned by `radians` about its middle. */
export function turnedBoundsOutline(bounds: Bounds, radians: number): Bounds {
  if (radians === 0) return bounds;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const width = bounds.width * cos + bounds.height * sin;
  const height = bounds.width * sin + bounds.height * cos;
  const middle = boundsMiddle(bounds);
  return { x: middle.x - width / 2, y: middle.y - height / 2, width, height };
}

/**
 * Where a three.js <group> must sit, and how far it turns about the vertical,
 * so that anything drawn inside it in the element's own unturned coordinates
 * comes out turned about `pivot`. A group places a point q at
 * position + turn(q), and turning about the pivot puts it at
 * pivot + turn(q − pivot), so the position is pivot − turn(pivot).
 */
export function turnGroupPosition(
  pivot: { x: number; y: number },
  radians: number,
): [number, number, number] {
  const turnedPivot = turnPointAbout(pivot, { x: 0, y: 0 }, radians);
  return [pivot.x - turnedPivot.x, pivot.y - turnedPivot.y, 0];
}

/**
 * How far to move a turned element after an edit moved its middle from
 * `middleBefore` to `middleAfter`, so that every point the edit left still in
 * the element's own coordinates also stays still in the world.
 *
 * Turning about a middle that has moved by d shifts every such point by
 * d − turn(d), so moving the element by turn(d) − d puts them back.
 */
export function keepInPlaceShift(
  middleBefore: { x: number; y: number },
  middleAfter: { x: number; y: number },
  radians: number,
): { x: number; y: number } {
  const moved = { x: middleAfter.x - middleBefore.x, y: middleAfter.y - middleBefore.y };
  const turned = turnPointAbout(moved, { x: 0, y: 0 }, radians);
  return { x: turned.x - moved.x, y: turned.y - moved.y };
}
