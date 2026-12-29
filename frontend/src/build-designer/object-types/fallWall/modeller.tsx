import { useEffect, useMemo } from "react";
import * as THREE from "three";

import { generateDominoes, type DominoData } from "../../dominoes/object-model";
import { DominoModeller } from "../../dominoes/modeller";
import { addFillDepthPush } from "../../dominoes/fillDepthPush";
import { useDominoDataStore } from "../../dominoes/store";
import { restoreDominoColors } from "../../dominoes/colorMemory";
import { getFormFactorSize } from "../../../form-factors/registry";
import type { DDObjectModellerProps } from "../base";
import { ddObjectTurnTransform } from "../registry";
import { fallWallLayout, type FallWallDDObject } from "./object-model";
import {
  dominoCenterX,
  rowCenterY,
  rowFloorZ,
  wallOffset,
  type WallProfilePoint,
} from "./layout";

/** The walls' color: painted the color of MDF, as builders' own walls are. */
const WALL_COLOR = "#d7c06d";
/** The color of the walls' edges, which are all that shows their shape in an unlit scene. */
const WALL_EDGE_COLOR = "#555555";

/**
 * The walls' filled faces, pushed a little away from the camera so their edge
 * lines, which lie exactly on the faces' borders, win every tie in the depth
 * test. It is the same capped push the dominoes' faces get (fillDepthPush.ts),
 * and it must stay the same: two surfaces pushed by different rules can be put
 * out of order. One material, shared by every fall wall.
 */
const WALL_MATERIAL = new THREE.MeshBasicMaterial({ color: WALL_COLOR });
WALL_MATERIAL.onBeforeCompile = addFillDepthPush;
// The edges' material, likewise shared.
const WALL_EDGE_MATERIAL = new THREE.LineBasicMaterial({ color: WALL_EDGE_COLOR });

/**
 * Where every domino goes, from the layout, on the build plane measured from
 * the corner of the element's bounds() (the default domino surface). Exported
 * for tests, which lay a wall out as the canvas does.
 */
export function placeFallWallDominoes(wall: FallWallDDObject): DominoData {
  const layout = fallWallLayout(wall);
  const thickness = getFormFactorSize(wall.formFactor).thickness;
  // Standing, the default orientation.
  const data = generateDominoes(layout.dominoCount);
  // The walls' origin, as measured from the bounds corner.
  const originX = -layout.footprintMinX;
  const originY = -layout.footprintMinY;
  // Each row, from the floor up.
  for (let row = 0; row < layout.rowCount; row++) {
    const centerY = originY + rowCenterY(layout, row, thickness);
    // Raised onto the row's tread through the lift off the surface.
    const lift = rowFloorZ(layout, row);
    // Each domino in the row, left to right.
    for (let place = 0; place < layout.dominoesPerRow; place++) {
      const i = row * layout.dominoesPerRow + place;
      data.positions[3 * i] = originX + dominoCenterX(layout, place);
      data.positions[3 * i + 1] = centerY;
      data.positions[3 * i + 2] = lift;
      // Turned to fall toward the front of the build plane, down the stairs.
      // A standing domino's direction is the way it falls.
      data.directions[2 * i] = 0;
      data.directions[2 * i + 1] = -1;
    }
  }
  return data;
}

/**
 * One wall's solid, ready to be placed: its side outline pushed out sideways by
 * the wall's width. `ExtrudeGeometry` takes a flat 2D outline (a three.js
 * `Shape`) and gives it depth along its own z, building the faces round its
 * sides and both ends. The outline is drawn in the wall's (y, z), so the
 * geometry is then turned to send the outline's x along world y, its y up
 * world z, and the extrusion along world x, across the walls.
 */
function wallGeometry(profile: WallProfilePoint[], wallWidth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(profile[0].y, profile[0].z);
  // Round the outline, point by point; the shape closes itself back to the start.
  for (let k = 1; k < profile.length; k++) shape.lineTo(profile[k].y, profile[k].z);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: wallWidth, bevelEnabled: false });
  // The columns of this matrix are where the outline's x, y and the extrusion
  // end up in the world.
  const turn = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(1, 0, 0),
  );
  geometry.applyMatrix4(turn);
  return geometry;
}

/**
 * Reached only through fallWallDefinition.modeller. Draws the walls,
 * regenerates the dominoes whenever the element changes, and hands drawing them
 * to DominoModeller.
 */
export default function FallWallModeller({ ddObject }: DDObjectModellerProps<FallWallDDObject>) {
  const put = useDominoDataStore((s) => s.put);
  const layout = fallWallLayout(ddObject);

  // `ddObject` is the dependency that matters: the store hands back a new
  // object whenever any property changes. A plain move recomputes the same
  // positions (they are measured from the element's corner), which is harmless.
  useEffect(() => {
    const data = placeFallWallDominoes(ddObject);
    // Colors for any domino painted before, by row and place (see
    // dominoes/colorMemory.ts). A no-op the first time.
    restoreDominoColors(ddObject, data);
    put(ddObject.id, data);
  }, [put, ddObject]);

  // One wall's solid and its outline, shared by every wall of this element.
  // Built again only when the wall's shape changes, not on a move. EdgesGeometry
  // keeps only the lines where two faces meet at an angle, so the outline has
  // no diagonals across the faces.
  const { wallProfile } = layout;
  const wallWidth = ddObject.wallWidth;
  const geometries = useMemo(() => {
    const solid = wallGeometry(wallProfile, wallWidth);
    return { solid, edges: new THREE.EdgesGeometry(solid) };
  }, [wallProfile, wallWidth]);
  // Free the GPU copies when the shape changes or the element goes.
  useEffect(
    () => () => {
      geometries.solid.dispose();
      geometries.edges.dispose();
    },
    [geometries],
  );

  // Where each wall stands, from the walls' origin: across by whole walls, and
  // back and up for every wall stacked beneath it.
  const walls: { key: string; position: [number, number, number] }[] = [];
  for (let wallUp = 0; wallUp < layout.wallsHigh; wallUp++) {
    const offset = wallOffset(layout, wallUp);
    // Each wall along this level.
    for (let wallAcross = 0; wallAcross < layout.wallsWide; wallAcross++) {
      walls.push({
        key: `${wallAcross}-${wallUp}`,
        position: [wallAcross * wallWidth, offset.y, offset.z],
      });
    }
  }

  // The element's turn on the build plane. The dominoes need none of their
  // own: their surface comes back from the registry turned already.
  const turn = ddObjectTurnTransform(ddObject);

  return (
    <>
      {/* A <group> is a three.js node that applies its position and turn to
          everything nested inside it: the outer one turns the walls with the
          element, the inner one puts them at the walls' origin. */}
      <group position={turn.position} rotation={turn.rotation}>
        <group position={[ddObject.position.x, ddObject.position.y, 0]}>
          {walls.map((wall) => (
            <group key={wall.key} position={wall.position}>
              <mesh geometry={geometries.solid} material={WALL_MATERIAL} />
              <lineSegments geometry={geometries.edges} material={WALL_EDGE_MATERIAL} />
            </group>
          ))}
        </group>
      </group>
      <DominoModeller ddObjectId={ddObject.id} />
    </>
  );
}
