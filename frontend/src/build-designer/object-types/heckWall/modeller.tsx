import { useEffect, useMemo } from "react";
import * as THREE from "three";

import { generateDominoes, ORIENTATION, type DominoData } from "../../dominoes/object-model";
import { DominoModeller } from "../../dominoes/modeller";
import { addFillDepthPush } from "../../dominoes/fillDepthPush";
import { useDominoDataStore } from "../../dominoes/store";
import { restoreDominoColors } from "../../dominoes/colorMemory";
import { surfaceTransform } from "../../dominoes/surfaceTransform";
import { getDominoSurface } from "../registry";
import type { DDObjectModellerProps } from "../base";
import {
  heckWallLayout,
  heckWallPlacement,
  TRIGGER_BOARD_THICKNESS,
  WALL_BOARD_THICKNESS,
  type HeckWallDDObject,
} from "./object-model";

/** The board's color: painted white, as the user's own boards are. */
const WALL_BOARD_COLOR = "#ffffff";
/** The trigger board's color: plain pine. */
const TRIGGER_BOARD_COLOR = "#e2c38f";
/** The color of both boards' edges, which are all that shows their shape in an unlit scene. */
const BOARD_EDGE_COLOR = "#555555";

// One box a millimeter on each side, and its twelve edges, shared by both
// boards and every heck wall: each board is this box stretched to its size by
// its <group>'s scale. EdgesGeometry keeps only the lines where two faces of
// the box meet, so the outline has no diagonals across the faces.
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_BOX_EDGES = new THREE.EdgesGeometry(UNIT_BOX);

/**
 * A board's filled faces, pushed a little away from the camera so their edge
 * lines, which lie exactly on the faces' borders, win every tie in the depth
 * test — the same capped push the dominoes' faces get (fillDepthPush.ts), and
 * it must stay the same: two surfaces pushed by different rules can be put out
 * of order. One material per color, shared by every heck wall.
 */
function boardMaterial(color: string) {
  const material = new THREE.MeshBasicMaterial({ color });
  material.onBeforeCompile = addFillDepthPush;
  return material;
}

const WALL_BOARD_MATERIAL = boardMaterial(WALL_BOARD_COLOR);
const TRIGGER_BOARD_MATERIAL = boardMaterial(TRIGGER_BOARD_COLOR);
// The edges' material, likewise shared.
const BOARD_EDGE_MATERIAL = new THREE.LineBasicMaterial({ color: BOARD_EDGE_COLOR });

/**
 * Where every domino goes, from the layout, in the face's own coordinates.
 * Exported for the build plan tests, which lay a wall out as the canvas does.
 */
export function placeHeckWallDominoes(wall: HeckWallDDObject): DominoData {
  const layout = heckWallLayout(wall);
  // FLAT against the face, each one's length across and its width up the face.
  const data = generateDominoes(layout.dominoCount, ORIENTATION.FLAT);
  layout.dominoes.forEach((domino, i) => {
    // z, the lift off the face, stays 0: each domino lies on the face.
    data.positions[3 * i] = domino.u;
    data.positions[3 * i + 1] = domino.v;
  });
  // Every direction stays at the default, along the face's across, which for
  // a FLAT domino is the way its length runs.
  return data;
}

/**
 * One board, drawn in the face's coordinates: a box `width` across from the
 * face's left edge, `height` up the face from `bottom`, and `thickness` deep,
 * reaching from `frontW` back to `frontW − thickness` (w is out from the face).
 */
function Board({
  width,
  bottom,
  height,
  frontW,
  thickness,
  material,
}: {
  width: number;
  bottom: number;
  height: number;
  frontW: number;
  thickness: number;
  material: THREE.Material;
}) {
  // Nothing to draw for a board of no size (a trigger board of no height, say).
  if (width <= 0 || height <= 0) return null;
  return (
    <group
      position={[width / 2, bottom + height / 2, frontW - thickness / 2]}
      scale={[width, height, thickness]}
    >
      <mesh geometry={UNIT_BOX} material={material} />
      <lineSegments geometry={UNIT_BOX_EDGES} material={BOARD_EDGE_MATERIAL} />
    </group>
  );
}

/**
 * Reached only through heckWallDefinition.modeller. Draws the board and the
 * trigger board, regenerates the dominoes whenever the wall changes, and hands
 * drawing them to DominoModeller, which lays them on the face (the registry's
 * getDominoSurface).
 */
export default function HeckWallModeller({ ddObject }: DDObjectModellerProps<HeckWallDDObject>) {
  const put = useDominoDataStore((s) => s.put);

  // `ddObject` is the dependency that matters: the store hands back a new
  // object whenever any property changes. A plain move recomputes the same
  // positions (they are on the face, not the floor), which is harmless.
  useEffect(() => {
    const data = placeHeckWallDominoes(ddObject);
    // Colors for any domino painted before, by row and place (see
    // dominoes/colorMemory.ts). A no-op the first time.
    restoreDominoColors(ddObject, data);
    put(ddObject.id, data);
  }, [put, ddObject]);

  // The boards are drawn inside the same face transform the dominoes are, so
  // they can be placed in face coordinates too.
  const face = useMemo(() => {
    const surface = getDominoSurface(ddObject);
    return surface ? surfaceTransform(surface) : null;
  }, [ddObject]);
  if (!face) return null;

  const placement = heckWallPlacement(ddObject);

  return (
    <>
      <group position={face.position} quaternion={face.turn}>
        {/* The board, behind the face, from the floor gap up. */}
        <Board
          width={ddObject.boardWidth}
          bottom={ddObject.floorGap}
          height={placement.faceTop - ddObject.floorGap}
          frontW={0}
          thickness={WALL_BOARD_THICKNESS}
          material={WALL_BOARD_MATERIAL}
        />
        {/* The trigger board, in front of the face, from the floor up. The
            bottom row of dominoes stands on its top edge. */}
        <Board
          width={ddObject.boardWidth}
          bottom={0}
          height={ddObject.triggerBoardHeight}
          frontW={TRIGGER_BOARD_THICKNESS}
          thickness={TRIGGER_BOARD_THICKNESS}
          material={TRIGGER_BOARD_MATERIAL}
        />
      </group>
      {/* Outside the face group: DominoModeller applies the same transform itself. */}
      <DominoModeller ddObjectId={ddObject.id} />
    </>
  );
}
