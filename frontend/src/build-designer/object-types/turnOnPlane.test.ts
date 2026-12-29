import { describe, expect, it } from "vitest";

import {
  applyDDObjectBounds,
  createDDObject,
  ddObjectTurnTransform,
  getColoringPlane,
  getDDObjectBounds,
  getDDObjectWorldBounds,
  getDominoLayoutAnchor,
  getDominoSurface,
  getPickPlane,
  keepTurnedElementInPlace,
  type DDObject,
  type DDObjectType,
} from "./registry";
import type { DominoSurface } from "./base";
import { normalizeField, type FieldElementDDObject } from "./fieldElement/object-model";
import { cursorFor } from "../canvas/resizeHandles";
import {
  boundsMiddle,
  keepInPlaceShift,
  rotationWithinHalfTurn,
  storedRotation,
  turnedBoundsOutline,
  turnPointAbout,
  turnRadians,
} from "./turnOnPlane";

/** A point on a surface, `across` mm along it and `up` mm up it, in the world. */
function pointOn(surface: DominoSurface, across: number, up: number) {
  return {
    x: surface.origin.x + surface.across.x * across + surface.up.x * up,
    y: surface.origin.y + surface.across.y * across + surface.up.y * up,
    z: surface.origin.z + surface.across.z * across + surface.up.z * up,
  };
}

/** Where a point in the element's own unturned frame ends up in the world. */
function inWorld(ddObject: DDObject, point: { x: number; y: number }) {
  return turnPointAbout(point, boundsMiddle(getDDObjectBounds(ddObject)!), turnRadians(ddObject));
}

/** Every type that can stand on the build plane, made with its defaults. */
const ELEMENT_TYPES: DDObjectType[] = ["fieldElement", "circleField", "heckWall", "fallWall"];

describe("the turn helpers", () => {
  it("turn a point counterclockwise, seen from above, for a positive angle in radians", () => {
    const turned = turnPointAbout({ x: 2, y: 1 }, { x: 1, y: 1 }, Math.PI / 2);
    expect(turned.x).toBeCloseTo(1);
    expect(turned.y).toBeCloseTo(2);
  });

  it("measure a quarter-turned rectangle as the same one on its side, about its middle", () => {
    const outline = turnedBoundsOutline({ x: 0, y: 0, width: 40, height: 10 }, Math.PI / 2);
    expect(outline.x).toBeCloseTo(15);
    expect(outline.y).toBeCloseTo(-15);
    expect(outline.width).toBeCloseTo(10);
    expect(outline.height).toBeCloseTo(40);
  });

  it("need no move to keep an unturned element in place", () => {
    expect(keepInPlaceShift({ x: 0, y: 0 }, { x: 5, y: 3 }, 0)).toEqual({ x: 0, y: 0 });
  });

  it("store a rotation as typed, less whole turns, and none for no turn", () => {
    expect(storedRotation(-30)).toBe(-30);
    expect(storedRotation(375)).toBe(15);
    expect(storedRotation(-375)).toBe(-15);
    expect(storedRotation(360)).toBeUndefined();
    expect(storedRotation(-720)).toBeUndefined();
    expect(storedRotation(0)).toBeUndefined();
  });

  it("show a dragged angle as the same turn between -180 and 180", () => {
    expect(rotationWithinHalfTurn(190)).toBe(-170);
    expect(rotationWithinHalfTurn(-190)).toBe(170);
    expect(rotationWithinHalfTurn(180)).toBe(180);
    expect(rotationWithinHalfTurn(-180)).toBe(180);
    expect(rotationWithinHalfTurn(45)).toBe(45);
    expect(rotationWithinHalfTurn(405)).toBe(45);
  });

  it("turn a positive rotation clockwise, as seen on screen", () => {
    // Clockwise from above takes a point east of the middle round to the south.
    const turned = turnPointAbout({ x: 1, y: 0 }, { x: 0, y: 0 }, turnRadians({ rotation: 90 }));
    expect(turned.x).toBeCloseTo(0);
    expect(turned.y).toBeCloseTo(-1);
  });

  it("turn each handle's cursor to the way the handle points", () => {
    expect(cursorFor("e")).toBe("ew-resize");
    expect(cursorFor("e", 90)).toBe("ns-resize");
    expect(cursorFor("e", 30)).toBe("nesw-resize");
    expect(cursorFor("n", 45)).toBe("nwse-resize");
    expect(cursorFor("ne", -45)).toBe("ew-resize");
  });
});

describe("a turned element", () => {
  for (const type of ELEMENT_TYPES) {
    it(`lays a ${type}'s dominoes on its surface turned with it`, () => {
      const unturned = createDDObject(type, "DDO-2");
      const turned = { ...unturned, rotation: 30 } as DDObject;
      const surfaceBefore = getDominoSurface(unturned)!;
      const surfaceAfter = getDominoSurface(turned)!;
      // A point on the surface, both ways, is the same point turned.
      const before = pointOn(surfaceBefore, surfaceBefore.width / 3, surfaceBefore.height / 4);
      const after = pointOn(surfaceAfter, surfaceBefore.width / 3, surfaceBefore.height / 4);
      const expected = inWorld(turned, before);
      expect(after.x).toBeCloseTo(expected.x);
      expect(after.y).toBeCloseTo(expected.y);
      expect(after.z).toBeCloseTo(before.z);
    });

    it(`draws a ${type}'s other parts turned the same way`, () => {
      const turned = { ...createDDObject(type, "DDO-2"), rotation: 30 } as DDObject;
      const transform = ddObjectTurnTransform(turned);
      const local = { x: 123, y: 45 };
      // A <group> puts a point at its position plus the point turned about
      // the group's own origin.
      const drawn = turnPointAbout(local, { x: 0, y: 0 }, transform.rotation[2]);
      const expected = inWorld(turned, local);
      expect(drawn.x + transform.position[0]).toBeCloseTo(expected.x);
      expect(drawn.y + transform.position[1]).toBeCloseTo(expected.y);
    });
  }

  it("colors a fall wall on its front, turned with it", () => {
    const unturned = createDDObject("fallWall", "DDO-2");
    const turned = { ...unturned, rotation: 90 } as DDObject;
    const planeBefore = getColoringPlane(unturned)!;
    const planeAfter = getColoringPlane(turned)!;
    const expected = inWorld(turned, planeBefore.origin);
    expect(planeAfter.origin.x).toBeCloseTo(expected.x);
    expect(planeAfter.origin.y).toBeCloseTo(expected.y);
    // Its across still runs level, so the coloring view stays upright.
    expect(planeAfter.across.z).toBeCloseTo(0);
  });

  it("is clicked on a fall wall's slope, from the front of the floor up to the back of the top, turned with it", () => {
    const unturned = createDDObject("fallWall", "DDO-2");
    const bounds = getDDObjectBounds(unturned)!;
    const slope = getPickPlane(unturned)!;
    // The bottom edge on the floor at the front, the top edge at the back.
    expect(slope.origin.y).toBeCloseTo(bounds.y);
    expect(slope.origin.z).toBeCloseTo(0);
    const top = pointOn(slope, 0, slope.height);
    expect(top.y).toBeCloseTo(bounds.y + bounds.height);
    expect(top.z).toBeGreaterThan(0);

    const turned = { ...unturned, rotation: 30 } as DDObject;
    const topTurned = pointOn(getPickPlane(turned)!, 0, slope.height);
    const expected = inWorld(turned, top);
    expect(topTurned.x).toBeCloseTo(expected.x);
    expect(topTurned.y).toBeCloseTo(expected.y);
  });

  it("is clicked on a heck wall's board, the plane it is colored on", () => {
    const wall = { ...createDDObject("heckWall", "DDO-2"), rotation: 30 } as DDObject;
    expect(getPickPlane(wall)).toEqual(getColoringPlane(wall));
  });

  it("takes up the rectangle round its turned footprint, and a circle field only its own square", () => {
    const field = { ...createDDObject("fieldElement", "DDO-2"), rotation: 90 } as DDObject;
    const bounds = getDDObjectBounds(field)!;
    const world = getDDObjectWorldBounds(field)!;
    expect(world.width).toBeCloseTo(bounds.height);
    expect(world.height).toBeCloseTo(bounds.width);

    const circle = { ...createDDObject("circleField", "DDO-3"), rotation: 45 } as DDObject;
    expect(getDDObjectWorldBounds(circle)).toEqual(getDDObjectBounds(circle));
  });

  it("keeps the far edge still while a handle is dragged", () => {
    const field = { ...createDDObject("fieldElement", "DDO-2"), rotation: 30 } as FieldElementDDObject;
    const bounds = getDDObjectBounds(field)!;
    // The west edge's middle, which dragging the east handle must not move.
    const westEdge = { x: bounds.x, y: bounds.y + bounds.height / 2 };
    const westBefore = inWorld(field, westEdge);

    const resized = applyDDObjectBounds(field, { ...bounds, width: bounds.width + 200 }, "e")!;
    const after = { ...field, ...keepTurnedElementInPlace(field, resized) } as FieldElementDDObject;
    const boundsAfter = getDDObjectBounds(after)!;
    expect(boundsAfter.width).toBeGreaterThan(bounds.width);
    const westAfter = inWorld(after, { x: boundsAfter.x, y: boundsAfter.y + boundsAfter.height / 2 });
    expect(westAfter.x).toBeCloseTo(westBefore.x);
    expect(westAfter.y).toBeCloseTo(westBefore.y);
  });

  it("keeps a field's anchor still when its dialog adds rows", () => {
    const field = { ...createDDObject("fieldElement", "DDO-2"), rotation: 45 } as FieldElementDDObject;
    const anchorBefore = getDominoLayoutAnchor(field)!;
    const patch = normalizeField({ ...field, rows: field.rows + 3 });
    const after = { ...field, ...keepTurnedElementInPlace(field, patch) } as FieldElementDDObject;
    expect(after.rows).toBe(field.rows + 3);
    const anchorAfter = getDominoLayoutAnchor(after)!;
    expect(anchorAfter.x).toBeCloseTo(anchorBefore.x);
    expect(anchorAfter.y).toBeCloseTo(anchorBefore.y);
  });
});
