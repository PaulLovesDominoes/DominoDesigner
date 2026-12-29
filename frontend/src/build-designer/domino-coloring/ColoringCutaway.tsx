import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

import { useStore } from "../../store";
import { findDDObjectGroup } from "@/build-designer/canvas/Scene";
import { useDominoDataStore } from "../dominoes/store";
import { surfaceOutward } from "../dominoes/surfaceTransform";
import { getColoringPlane } from "../object-types/registry";
import type { DDObjectId, DominoSurface } from "../object-types/base";
import { dominoHeightOffSurface } from "./image-map/object-model";

/**
 * How far past the element's own dominoes the hole starts, as a multiple of
 * their height off the coloring plane. Everything coloring draws over the
 * dominoes (outlines, previews, a picture laid above them, an expanded domino)
 * lies within this.
 */
const OVERLAY_CLEARANCE_HEIGHTS = 2;

/** A little more room on top of that, for an element whose dominoes are very thin. */
const CLEARANCE_MARGIN_MM = 5;

/**
 * How far the hole reaches past the coloring plane's sides and top, so the
 * mode outline round it shows too. Not past its bottom: a wall's plane starts
 * at the floor, and the floor in front of it would be cut.
 */
const HOLE_MARGIN_MM = 20;

/**
 * While coloring, cuts a hole through whatever stands between the camera and
 * the element being colored, so another element in front of it can't hide it.
 * Everything else, including the parts of that other element beside the hole,
 * is still drawn, so the colors can be matched to the neighbors.
 *
 * It is done with *clipping planes*: planes given to a material (the object
 * that says how a mesh's surface is painted), which then paints nothing on
 * their far side. With `clipIntersection` on, a point is cut only when it is
 * on the far side of every plane at once, so five planes make a box-shaped
 * hole: four standing on the edges of the coloring plane, reaching toward the
 * camera, and one just in front of the element, past the furthest it reaches
 * toward the camera (a heck wall's trigger board stands in front of its face)
 * and past what coloring draws over the dominoes. That is measured from the
 * element's meshes as drawn, so no type has to say how far it reaches. The
 * element itself is behind that plane, so it is never cut.
 *
 * Only drawing is cut. Clicks are found by raycasting, which ignores clipping,
 * but the coloring tools only test the element being colored.
 */
export default function ColoringCutaway() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const dominoColoringId = useStore((s) => s.dominoColoringId);
  const ddObject = useStore((s) => (s.dominoColoringId ? s.ddObjects[s.dominoColoringId] : undefined));
  // What the element's drawn size depends on: its dominoes, and Expand.
  const dataVersion = useDominoDataStore((s) =>
    dominoColoringId ? s.versions[dominoColoringId] : undefined,
  );
  const dominoExpanded = useStore((s) => s.dominoExpanded);
  // Everything else on the plane, so materials drawn since are given the hole too.
  const ddObjects = useStore((s) => s.ddObjects);

  useEffect(() => {
    if (!ddObject) return;
    const plane = getColoringPlane(ddObject);
    if (!plane) return;

    const clearanceMm =
      Math.max(
        reachInFront(scene, ddObject.id, plane),
        OVERLAY_CLEARANCE_HEIGHTS * dominoHeightOffSurface(ddObject),
      ) + CLEARANCE_MARGIN_MM;
    const holePlanes = holeBoxPlanes(plane, clearanceMm);

    // Material-level clipping is off in three.js unless asked for.
    gl.localClippingEnabled = true;
    // Every material in the scene, once each (many meshes share one).
    const clippedMaterials = new Set<THREE.Material>();
    scene.traverse((object) => {
      const material = (object as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!material) return;
      for (const each of Array.isArray(material) ? material : [material]) clippedMaterials.add(each);
    });
    // Give each the hole.
    for (const material of clippedMaterials) {
      material.clippingPlanes = holePlanes;
      material.clipIntersection = true;
    }
    invalidate();

    return () => {
      // Take the hole away again from every material given it.
      for (const material of clippedMaterials) {
        material.clippingPlanes = null;
        material.clipIntersection = false;
      }
      gl.localClippingEnabled = false;
      invalidate();
    };
  }, [gl, scene, invalidate, ddObject, dataVersion, dominoExpanded, ddObjects]);

  return null;
}

/**
 * How far the element's own meshes reach in front of its coloring plane. Each
 * mesh is measured by the box round it in its own frame, which for these
 * elements lines up with the plane.
 */
function reachInFront(scene: THREE.Object3D, ddObjectId: DDObjectId, plane: DominoSurface): number {
  const group = findDDObjectGroup(scene, ddObjectId);
  if (!group) return 0;
  const outward = surfaceOutward(plane);
  const origin = new THREE.Vector3(plane.origin.x, plane.origin.y, plane.origin.z);

  group.updateWorldMatrix(true, true);
  const corner = new THREE.Vector3();
  const box = new THREE.Box3();
  let reachMm = 0;
  // Every mesh the element draws.
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (object instanceof THREE.InstancedMesh) {
      object.computeBoundingBox();
      if (!object.boundingBox) return;
      box.copy(object.boundingBox);
    } else {
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      if (!object.geometry.boundingBox) return;
      box.copy(object.geometry.boundingBox);
    }
    if (box.isEmpty()) return;
    // Each of the box's eight corners, carried into the world.
    for (let cornerIndex = 0; cornerIndex < 8; cornerIndex++) {
      corner
        .set(
          cornerIndex & 1 ? box.max.x : box.min.x,
          cornerIndex & 2 ? box.max.y : box.min.y,
          cornerIndex & 4 ? box.max.z : box.min.z,
        )
        .applyMatrix4(object.matrixWorld);
      reachMm = Math.max(reachMm, corner.sub(origin).dot(outward));
    }
  });
  return reachMm;
}

/**
 * The five planes of the hole, a box over the coloring plane (widened by
 * HOLE_MARGIN_MM at the sides and top) starting `clearanceMm` in front of it
 * and running on toward the camera.
 *
 * three.js measures a point against a plane as normal · point + constant, and
 * with clipIntersection cuts it only where that is negative for all five. So
 * each plane faces out of the box: for "at least `distance` along direction d
 * from the corner", the normal is −d and the constant d · corner + distance.
 */
function holeBoxPlanes(plane: DominoSurface, clearanceMm: number): THREE.Plane[] {
  const corner = new THREE.Vector3(plane.origin.x, plane.origin.y, plane.origin.z);
  const across = new THREE.Vector3(plane.across.x, plane.across.y, plane.across.z);
  const up = new THREE.Vector3(plane.up.x, plane.up.y, plane.up.z);
  const outward = surfaceOutward(plane);

  /** The plane keeping the box on the side where `direction · (p − corner)` is at least `distance`. */
  const atLeast = (direction: THREE.Vector3, distance: number) =>
    new THREE.Plane(direction.clone().negate(), direction.dot(corner) + distance);
  /** The plane keeping the box on the side where it is at most `distance`. */
  const atMost = (direction: THREE.Vector3, distance: number) =>
    new THREE.Plane(direction.clone(), -(direction.dot(corner) + distance));

  return [
    atLeast(across, -HOLE_MARGIN_MM),
    atMost(across, plane.width + HOLE_MARGIN_MM),
    atLeast(up, 0),
    atMost(up, plane.height + HOLE_MARGIN_MM),
    atLeast(outward, clearanceMm),
  ];
}
