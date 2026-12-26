import * as THREE from "three";

import type { DominoSurface } from "../object-types/base";

/**
 * Where a domino surface sits and which way it faces, as the position and turn
 * of a three.js <group>. A <group> is a node that applies its own position and
 * turn to everything nested inside it, so anything drawn inside this one can be
 * placed in the surface's own coordinates — across, up, and out of the surface
 * — the ones DominoData.positions are in. The turn is a quaternion, three.js's
 * usual way of holding a rotation, made from the surface's three directions.
 *
 * For the default surface, the build plane, the turn is none at all and the
 * position is the corner of the element's bounds().
 */
export interface SurfaceTransform {
  position: readonly [number, number, number];
  turn: THREE.Quaternion;
}

export function surfaceTransform(surface: DominoSurface): SurfaceTransform {
  const across = new THREE.Vector3(surface.across.x, surface.across.y, surface.across.z);
  const up = new THREE.Vector3(surface.up.x, surface.up.y, surface.up.z);
  const outward = surfaceOutward(surface);
  // makeBasis builds the rotation that takes the group's own x, y and z onto
  // the three given directions.
  const turn = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(across, up, outward),
  );
  return { position: [surface.origin.x, surface.origin.y, surface.origin.z], turn };
}

/** The way out of a surface, which a domino stands up into: across × up. */
export function surfaceOutward(surface: DominoSurface): THREE.Vector3 {
  return new THREE.Vector3(surface.across.x, surface.across.y, surface.across.z).cross(
    new THREE.Vector3(surface.up.x, surface.up.y, surface.up.z),
  );
}

/**
 * A point in the world, in the surface's own 2D coordinates: how far it is
 * across the surface and how far up it, from the surface's lower-left corner.
 * The point is projected straight onto the surface, so its distance in front of
 * or behind it makes no difference.
 *
 * This is how a pointer event's `e.point`, which R3F gives in world
 * coordinates, becomes a point the coloring tools can compare with
 * `DominoData.positions`. For the build plane it is only a subtraction of the
 * surface's corner.
 */
export function worldToSurface(
  surface: DominoSurface,
  point: { x: number; y: number; z: number },
): { x: number; y: number } {
  const offsetX = point.x - surface.origin.x;
  const offsetY = point.y - surface.origin.y;
  const offsetZ = point.z - surface.origin.z;
  // A dot product with a unit direction measures how far along it the offset
  // reaches.
  return {
    x: offsetX * surface.across.x + offsetY * surface.across.y + offsetZ * surface.across.z,
    y: offsetX * surface.up.x + offsetY * surface.up.y + offsetZ * surface.up.z,
  };
}
