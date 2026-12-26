import { describe, expect, it } from "vitest";
import * as THREE from "three";

import type { DominoSurface } from "../object-types/base";
import { surfaceOutward, surfaceTransform, worldToSurface } from "./surfaceTransform";

/** The build plane under a field whose bounds() corner is at (100, 200). */
const buildPlaneSurface: DominoSurface = {
  origin: { x: 100, y: 200, z: 0 },
  across: { x: 1, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  width: 500,
  height: 300,
};

/** A face leaning back 13° from vertical, as a heck wall's does. */
const tiltRadians = (13 * Math.PI) / 180;
const leaningSurface: DominoSurface = {
  origin: { x: 50, y: 80, z: 0 },
  across: { x: 1, y: 0, z: 0 },
  up: { x: 0, y: Math.sin(tiltRadians), z: Math.cos(tiltRadians) },
  width: 600,
  height: 610,
};

/** The world point `across` mm across the surface, `up` mm up it and `out` mm in front of it. */
function pointOn(surface: DominoSurface, across: number, up: number, out: number) {
  const outward = surfaceOutward(surface);
  return {
    x: surface.origin.x + across * surface.across.x + up * surface.up.x + out * outward.x,
    y: surface.origin.y + across * surface.across.y + up * surface.up.y + out * outward.y,
    z: surface.origin.z + across * surface.across.z + up * surface.up.z + out * outward.z,
  };
}

describe("worldToSurface", () => {
  it("is only a subtraction of the corner on the build plane", () => {
    const onSurface = worldToSurface(buildPlaneSurface, { x: 130, y: 260, z: 0 });
    expect(onSurface.x).toBeCloseTo(30);
    expect(onSurface.y).toBeCloseTo(60);
  });

  it("finds how far across and up a leaning face a point is", () => {
    const onSurface = worldToSurface(leaningSurface, pointOn(leaningSurface, 120, 340, 0));
    expect(onSurface.x).toBeCloseTo(120);
    expect(onSurface.y).toBeCloseTo(340);
  });

  it("ignores how far in front of the surface the point is", () => {
    // A pointer lands on the coloring tool's catch plane, a little in front of
    // the face, and must still name the point on the face behind it.
    const onSurface = worldToSurface(leaningSurface, pointOn(leaningSurface, 120, 340, 7));
    expect(onSurface.x).toBeCloseTo(120);
    expect(onSurface.y).toBeCloseTo(340);
  });
});

describe("surfaceTransform", () => {
  it("places a point given in surface coordinates where worldToSurface finds it", () => {
    const placement = surfaceTransform(leaningSurface);
    // What a <group> with this position and turn does to a point nested in it.
    const world = new THREE.Vector3(120, 340, 0)
      .applyQuaternion(placement.turn)
      .add(new THREE.Vector3(...placement.position));
    const onSurface = worldToSurface(leaningSurface, world);
    expect(onSurface.x).toBeCloseTo(120);
    expect(onSurface.y).toBeCloseTo(340);
  });

  it("does not turn the build plane", () => {
    const placement = surfaceTransform(buildPlaneSurface);
    expect(placement.turn.equals(new THREE.Quaternion())).toBe(true);
    expect(placement.position).toEqual([100, 200, 0]);
  });
});
