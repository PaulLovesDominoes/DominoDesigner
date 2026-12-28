import { useEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

import type { DominoSize } from "../../form-factors/base";
import { DEFAULT_FORM_FACTOR_ID, getFormFactorSize } from "../../form-factors/registry";
import type { DDObjectId } from "../object-types/base";
import {
  getColoringPlane,
  getDominoSize,
  getDominoSurface,
  hasColoringPlaneOfItsOwn,
} from "../object-types/registry";
import { useDominoDataStore } from "./store";
import { useDominoSelectionStore } from "./selectionStore";
import { useColorLookupStore } from "../../domino-inventory/colorLookupStore";
import {
  DEFAULT_DOMINO_COLOR,
  ORIENTATION,
  coloringTileDepth,
  isHiddenColorId,
  orientedDominoSize,
  withoutHiddenColorId,
  type DominoOrientation,
} from "./object-model";
import { resolveDominoExpansion, resolveDrawnDominoFaces } from "./expansion";
import { surfaceTransform } from "./surfaceTransform";
import { addFillDepthPush } from "./fillDepthPush";
import { resolveUnpaintedTopZ } from "../domino-coloring/image-map/underlay";
import { useStore } from "../../store";

/**
 * The shared drawing half of the domino system. Every element type that owns
 * dominoes (fields today; walls, towers, lines later) writes its dominoes into
 * the dominoes store, then renders this — so the actual meshes live in one place
 * and a new element type never re-implements drawing. The parent decides *where*
 * the dominoes go (positions/orientations in the store); this decides *how* they
 * are drawn.
 *
 * Two objects share one set of per-domino transforms: a filled InstancedMesh
 * (one geometry/material/draw call, per-domino color) and an edge outline.
 * The outline can't be an InstancedMesh — InstancedMesh renders triangles, not
 * lines — so it is an instanced LineSegments: one base EdgesGeometry with
 * per-instance aOffset/aScale attributes placed by a patched line material. That
 * keeps it to one draw call and no per-object allocation, the same budget as the
 * filled mesh.
 *
 * Both are drawn at the element's own domino size (its form factor's, through
 * the registry's getDominoSize), grown by whatever dominoes/expansion.ts reports
 * while domino coloring mode's Expand toggle is on. Growth is per-instance
 * (a scale in the matrix, a vec3 in aScale) precisely so neither geometry has to
 * be rebuilt — that would remount the InstancedMesh on every toggle.
 */

// How far toward the camera a *selected* domino's outline sits (mm). Every
// outline in a field is one instanced draw call, so two dominoes sharing an edge
// — which is every pair once they touch, whether expanded or at zero spacing —
// tie the depth test there and the higher instance index wins. Layout is
// row-major, so without this the neighbours above and to the right overdraw a
// selected domino's white edges and the selection reads as an L rather than a
// box. Small enough to be invisible against a domino's own length, large enough
// to clear depth-buffer quantization at any plane size this app allows.
const SELECTED_OUTLINE_Z_BIAS = 0.5;

// One domino's outline per domino size: the 12 box edges as line segments,
// centered on the origin, axes matching the filled box below. Built once per
// size and never freed — there are only as many as there are form factors, and
// each field clones only its tiny position attribute. Keyed by the size object
// itself, which is safe because sizes come from the form factor registry, so
// every field of one form factor hands in the very same object.
const dominoEdgesBySize = new Map<DominoSize, THREE.EdgesGeometry>();
function dominoEdgesFor(size: DominoSize) {
  let edges = dominoEdgesBySize.get(size);
  if (!edges) {
    edges = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(size.thickness, size.width, size.length),
    );
    dominoEdgesBySize.set(size, edges);
  }
  return edges;
}

// The two outline colors, held as THREE.Color so the hex is converted from sRGB
// into three's linear working space exactly once, at module load. That
// conversion is required, not cosmetic: the shader patch below assigns
// vOutlineColor straight into diffuseColor, which is already in the working
// space, so a raw hex/255 would be gamma-brightened a second time by the
// renderer's output conversion and come out visibly lighter than asked for —
// the same trap the fill's setRGB(..., SRGBColorSpace) call documents. Pure
// black and pure white are invariant under it, which is why this only became
// load-bearing once the unselected outline stopped being black.
const OUTLINE_COLOR = new THREE.Color().setHex(0x606060, THREE.SRGBColorSpace);
const SELECTED_OUTLINE_COLOR = new THREE.Color().setHex(0xffffff, THREE.SRGBColorSpace);

// A single line material shared by every field's outline, patched to place each
// instance from its aOffset/aScale/aOrientation/aDirection attributes (three has
// no instanced-line transform of its own) and to color it per-instance via
// aOutlineColor —
// domino coloring mode outlines a selected domino in SELECTED_OUTLINE_COLOR,
// everything else stays OUTLINE_COLOR (see DominoModeller's copy effect).
// Stateless, so sharing across every field in the app is safe: the
// color/offset/scale all come from per-instance attributes on each field's own
// geometry, never from a uniform on this shared material.
//
// Deliberately constructed with no `color`: the fragment patch overwrites
// diffuseColor after <color_fragment> has computed it, so the material's own
// color is discarded and setting it here changes nothing. Change the two
// constants above instead.
const outlineMaterial = new THREE.LineBasicMaterial();
outlineMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      "#include <common>\nattribute vec3 aOffset;\nattribute vec3 aScale;\nattribute float aOrientation;\nattribute vec2 aDirection;\nattribute vec3 aOutlineColor;\nvarying vec3 vOutlineColor;",
    )
    // Replaces the stock `vec3 transformed = vec3( position );`. Each corner of
    // the one-domino outline is scaled, then laid the way the domino sits, then
    // turned about the surface's perpendicular to face the domino's direction (a
    // unit vector, so its x and y are the cosine and sine of the turn), then
    // moved to the domino's place.
    //
    // "Laid the way it sits" swaps the box's axes round. The box is built
    // thickness by width by length along its x, y and z, which is a standing
    // domino: thickness along its direction, width across, length up. GLSL's
    // `.xzy` reads a vector's parts in that order, so `scaled.xzy` puts the
    // length across and the width up, which is SIDEWAYS; `scaled.zyx` puts the
    // length along and the thickness up, which is FLAT. These must match
    // BOX_AXIS_ROLES below.
    .replace(
      "#include <begin_vertex>",
      [
        "vec3 scaled = position * aScale;",
        "vec3 laid = aOrientation < 0.5 ? scaled : (aOrientation < 1.5 ? scaled.xzy : scaled.zyx);",
        "vec3 transformed = vec3(",
        "  aDirection.x * laid.x - aDirection.y * laid.y,",
        "  aDirection.y * laid.x + aDirection.x * laid.y,",
        "  laid.z) + aOffset;",
        "vOutlineColor = aOutlineColor;",
      ].join("\n"),
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vOutlineColor;")
    .replace(
      "#include <color_fragment>",
      "#include <color_fragment>\ndiffuseColor.rgb = vOutlineColor;",
    );
};

// The filled box's material, likewise shared by every field, patched to throw
// away a hidden domino's pixels — `discard` writes no color and no depth, so the
// domino is simply not there on screen.
//
// Deliberately a discard rather than either obvious alternative, and the reason
// is clicking rather than looks:
//
//   - three's Raycaster is plain JavaScript on the CPU. It loops the
//     InstancedMesh's instances, reads each instanceMatrix, and does
//     ray-versus-triangle maths against this geometry's vertex positions. It
//     never asks the GPU anything and has no idea a shader exists — so a
//     discarded domino is still fully hittable by DominoColoringTool's
//     hitDominoIndex, which is what lets an invisible domino be clicked and
//     unhidden.
//   - Collapsing a hidden domino's *matrix* to zero scale would be simpler and
//     would break exactly that, the matrix being CPU data the raycaster reads.
//     Worse, rubber-band selection reads `positions` directly and would keep
//     working — so drag-select would find dominoes that clicking could not.
//   - transparent + alpha 0 would look identical to this but costs alpha
//     blending and render-order sorting for nothing, visibility here being
//     all-or-nothing. That is the route a partly see-through ghost would need.
//
// The fill is also pushed a little away from the camera before the depth test,
// so the outline wins every tie against the faces it lies on, at any angle,
// without the push ever carrying a face behind something really in front of
// it — see fillDepthPush.ts, and dominoes/CLAUDE.md on coincident edges.
const dominoFillMaterial = new THREE.MeshBasicMaterial();
dominoFillMaterial.onBeforeCompile = (shader) => {
  addFillDepthPush(shader);
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      "#include <common>\nattribute float aVisible;\nvarying float vVisible;",
    )
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvVisible = aVisible;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying float vVisible;")
    // Earliest hook in the fragment shader, so a hidden domino costs nothing
    // beyond the interpolation that got us here.
    .replace(
      "#include <clipping_planes_fragment>",
      "#include <clipping_planes_fragment>\nif (vVisible < 0.5) discard;",
    );
};

// Reused across the copy loop so a field of 10,000 dominoes allocates nothing.
// Safe to share between modellers: the loop below is synchronous.
const scratchMatrix = new THREE.Matrix4();
const scratchColor = new THREE.Color();
// Written into aScale for a hidden, unselected domino — a zero vector shrinks
// its outline segments to zero length, i.e. draws nothing.
const NO_OUTLINE_SCALE = { x: 0, y: 0, z: 0 };

// The three directions a domino is measured in as it sits on its surface:
// along its direction, across it, and up off the surface (see
// dominoes/object-model.ts's orientedDominoSize).
const ALONG = 0;
const ACROSS = 1;
const UP = 2;
type DominoAxis = typeof ALONG | typeof ACROSS | typeof UP;

/**
 * For each orientation, which of those three directions each axis of the box
 * geometry ends up pointing in. The box is built thickness by width by length
 * along its own x, y and z (buildFillGeometry and dominoEdgesFor), which is a
 * standing domino. Must match the outline shader's `.xzy` and `.zyx` above.
 */
const BOX_AXIS_ROLES: Record<DominoOrientation, readonly [DominoAxis, DominoAxis, DominoAxis]> = {
  [ORIENTATION.STANDING]: [ALONG, ACROSS, UP],
  // Thickness along, width up, length across.
  [ORIENTATION.SIDEWAYS]: [ALONG, UP, ACROSS],
  // Thickness up, width across, length along.
  [ORIENTATION.FLAT]: [UP, ACROSS, ALONG],
};

/**
 * Which way along its direction each box axis points: 1, or −1 for backwards.
 *
 * Swapping two of a box's axes, as SIDEWAYS and FLAT do, doesn't turn the box:
 * it mirrors it, as a reflection would. A mirrored box is inside out. Each of
 * its triangles has a front side, the one its corners go round
 * counter-clockwise on, and three.js skips drawing the back side of a triangle
 * (it can't be seen on a closed box, so drawing it is wasted work). Inside out,
 * the front sides face inward, so the box shows its far faces through its near
 * ones. Pointing one swapped axis backwards mirrors the box a second time,
 * which puts it right side out. The box is the same either way round about its
 * center, so its shape doesn't change. Only the filled box needs this: a line
 * has no front or back.
 */
const BOX_AXIS_SIGNS: Record<DominoOrientation, readonly [1 | -1, 1 | -1, 1 | -1]> = {
  [ORIENTATION.STANDING]: [1, 1, 1],
  [ORIENTATION.SIDEWAYS]: [1, 1, -1],
  [ORIENTATION.FLAT]: [1, 1, -1],
};

/**
 * The three orientations, in the order of their values, so a list built by
 * mapping over this one can be indexed by a domino's orientation.
 */
const ORIENTATIONS: readonly DominoOrientation[] = [
  ORIENTATION.STANDING,
  ORIENTATION.SIDEWAYS,
  ORIENTATION.FLAT,
];

// The instance matrix's three columns, three numbers each, written by
// writeRoleColumn and copied into scratchMatrix straight away. Like
// scratchMatrix, it is scratch paper reused for every domino, so the copy loop
// makes no new objects for the garbage collector to clear up.
const scratchColumns = new Float64Array(9);
// How much each of the box's three axes is stretched, for the outline's aScale.
const boxAxisScales = new Float64Array(3);

/**
 * Writes one column of a domino's instance matrix into scratchColumns. Each of
 * the first three columns of a 4×4 matrix says where one of the box's own axes
 * ends up: this one is box axis `boxAxis`, pointing in direction `role` once
 * laid, stretched by `scale`. Along is the domino's direction, across is a
 * quarter-turn counter-clockwise from it, and up is straight out of the
 * surface.
 */
function writeRoleColumn(
  role: DominoAxis,
  scale: number,
  directionX: number,
  directionY: number,
  boxAxis: number,
) {
  const start = boxAxis * 3;
  if (role === ALONG) {
    scratchColumns[start] = directionX * scale;
    scratchColumns[start + 1] = directionY * scale;
    scratchColumns[start + 2] = 0;
  } else if (role === ACROSS) {
    scratchColumns[start] = -directionY * scale;
    scratchColumns[start + 1] = directionX * scale;
    scratchColumns[start + 2] = 0;
  } else {
    scratchColumns[start] = 0;
    scratchColumns[start + 1] = 0;
    scratchColumns[start + 2] = scale;
  }
}

/**
 * An instanced copy of the domino outline sized for `capacity` dominoes. Clones
 * the base edge positions (cheap; avoids sharing a GPU buffer that one field's
 * dispose would free out from under another) and owns its own per-instance
 * aOffset (vec3) / aScale (vec3) buffers, written each version by the copy
 * effect. instanceCount is fixed at construction, hence the caller keys on it —
 * and on the domino size, since the edges are drawn at that size.
 *
 * aScale is a vec3 rather than a single float because expansion is per side
 * (object-types/base.ts's DominoExpansion), so a type can grow its dominoes by
 * different amounts on different axes. A zero vector collapses an instance's
 * segments to nothing, which is the mechanism to reach for if per-domino
 * invisibility is ever needed again.
 */
function buildOutlineGeometry(capacity: number, size: DominoSize) {
  const g = new THREE.InstancedBufferGeometry();
  g.instanceCount = capacity;
  g.setAttribute("position", dominoEdgesFor(size).getAttribute("position").clone());
  g.setAttribute("aOffset", new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
  g.setAttribute("aScale", new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
  g.setAttribute(
    "aOrientation",
    new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1),
  );
  g.setAttribute(
    "aDirection",
    new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2),
  );
  // Left zero-initialized: the copy effect writes an outline color for every
  // instance below d.count, and instanceCount keeps the rest from being drawn.
  g.setAttribute(
    "aOutlineColor",
    new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3),
  );
  return g;
}

/**
 * The filled box, plus the one per-domino attribute dominoFillMaterial's shader
 * patch reads. This exists as a built geometry rather than an inline
 * <boxGeometry> only because an InstancedBufferAttribute has to be attached to
 * it; the box itself is just one domino at the element's domino size. Keyed and
 * disposed on capacity and size like the outline geometry.
 */
function buildFillGeometry(capacity: number, size: DominoSize) {
  const g = new THREE.BoxGeometry(size.thickness, size.width, size.length);
  g.setAttribute("aVisible", new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1));
  return g;
}

/**
 * Draws the dominoes stored under `ddObjectId`, on the parent element's domino
 * surface (the registry's getDominoSurface: the build plane at the corner of
 * its bounds() for a field, the tilted face of the board for a heck wall), or,
 * for a fall wall in domino coloring, as tiles on its coloring plane (see
 * drawsTiles).
 * Subscribes to the store's version counter (the buffers mutate in place, so
 * the version — not the buffer reference — is the change signal) and re-copies
 * the columns across whenever it bumps.
 */
export function DominoModeller({ ddObjectId }: { ddObjectId: DDObjectId }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);

  const data = useDominoDataStore((s) => s.dominoes.get(ddObjectId));
  const version = useDominoDataStore((s) => s.versions[ddObjectId]);
  // Selection changes independently of DominoData itself (domino coloring mode's
  // click/drag/arrow-key gestures never touch positions/colors/hidden), so this
  // needs its own version subscription to trigger the copy effect below.
  const selectionVersion = useDominoSelectionStore((s) => s.versions[ddObjectId]);
  // A paint brush's hover footprint is drawn the same white but is counted
  // separately, so it needs its own version subscription — see the store for why
  // the two counters are not one.
  const brushHoverVersion = useDominoSelectionStore((s) => s.hoverVersions[ddObjectId]);
  // Resolves a domino's colorId to actual RGB; changes reference whenever the
  // inventory does (colorLookupStore.ts), so editing or deleting an
  // inventory color redraws every domino painted with it.
  const rgbById = useColorLookupStore((s) => s.rgbById);
  // The three inputs resolveDominoExpansion reads. Subscribed individually
  // (primitives and the store's own DDObject reference) rather than calling the
  // resolver in a selector, which would return a fresh object every render — the
  // useShallow trap, see that function's doc.
  const dominoExpanded = useStore((s) => s.dominoExpanded);
  const dominoColoringId = useStore((s) => s.dominoColoringId);
  const ddObject = useStore((s) => s.ddObjects[ddObjectId]);
  // The one resolveUnpaintedTopZ read beyond dominoColoringId. Same reasoning as
  // above: subscribe to the inputs, call the resolver in the effect. The image
  // record is the store's own reference, not a computed object, so it is exempt
  // from useShallow.
  const imageMap = useStore((s) => s.imageMaps[ddObjectId]);

  const capacity = data?.capacity ?? 0;
  // A stable reference while the element's form factor stays the same (see
  // getDominoSize), so it is safe as a memo dependency. The fallback only covers
  // the moment between an element being removed and this unmounting.
  const size = ddObject ? getDominoSize(ddObject) : getFormFactorSize(DEFAULT_FORM_FACTOR_ID);

  const outlineGeometry = useMemo(() => buildOutlineGeometry(capacity, size), [capacity, size]);
  useEffect(() => () => outlineGeometry.dispose(), [outlineGeometry]);

  const fillGeometry = useMemo(() => buildFillGeometry(capacity, size), [capacity, size]);
  useEffect(() => () => fillGeometry.dispose(), [fillGeometry]);

  // Whether the dominoes are drawn as tiles on the coloring plane rather than
  // as themselves: only for an element colored on a plane of its own (a fall
  // wall), and only while it is in domino coloring. Its dominoes are seen from
  // the side there, each partly hidden by the ones in front, so each is drawn
  // as a thin tile the shape of the part of it that is seen (its face, see
  // faces.ts). That makes it work like a heck wall: a click lands on the tile
  // it looks like it lands on, a selected domino's white box goes round only
  // what is seen, and a picture can be laid above or below the tiles.
  const drawsTiles =
    !!ddObject && dominoColoringId === ddObjectId && hasColoringPlaneOfItsOwn(ddObject);

  // Where the surface the dominoes lie on is, and which way it faces, as the
  // position and turn of the <group> every domino is drawn inside, so each
  // domino is placed in the surface's own coordinates (see surfaceTransform).
  // The coloring plane instead, while drawing tiles.
  const surfacePlacement = useMemo(() => {
    if (!ddObject) return null;
    const surface = drawsTiles ? getColoringPlane(ddObject) : getDominoSurface(ddObject);
    return surface ? surfaceTransform(surface) : null;
  }, [ddObject, drawsTiles]);

  // Copy the SoA columns into the filled mesh's instance buffers and the
  // outline's per-instance attributes. Neither reads DominoData at draw time:
  // the InstancedMesh owns instanceMatrix/instanceColor and the outline owns
  // aOffset/aScale, so every change is written across here. The outline's
  // placement attributes come only from positions and the current expansion — a
  // color edit never touches them.
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const d = useDominoDataStore.getState().get(ddObjectId);
    if (!d) return;
    const selection = useDominoSelectionStore.getState().get(ddObjectId);
    const brushHover = useDominoSelectionStore.getState().getBrushHover(ddObjectId);

    const aOffset = outlineGeometry.getAttribute("aOffset") as THREE.InstancedBufferAttribute;
    const aScale = outlineGeometry.getAttribute("aScale") as THREE.InstancedBufferAttribute;
    const aDirection = outlineGeometry.getAttribute("aDirection") as THREE.InstancedBufferAttribute;
    const aOrientation = outlineGeometry.getAttribute(
      "aOrientation",
    ) as THREE.InstancedBufferAttribute;
    const aOutlineColor = outlineGeometry.getAttribute(
      "aOutlineColor",
    ) as THREE.InstancedBufferAttribute;
    const aVisible = fillGeometry.getAttribute("aVisible") as THREE.InstancedBufferAttribute;

    // Uniform across the whole element, so resolved once rather than per domino.
    // Its x, y and z are along, across and up off the surface, whatever way
    // the dominoes lie (see dominoes/expansion.ts).
    const e = resolveDominoExpansion(ddObjectId);
    // Both geometries are centered on their origin, so growing by different
    // amounts on opposite faces is a scale plus a shift of the center. The
    // shift is in the domino's own terms (along its direction, across it), so
    // it is turned with each domino below.
    const shiftAlong = (e.x1 - e.x0) / 2;
    const shiftAcross = (e.y1 - e.y0) / 2;

    // Non-null while a picture is being shown *behind* the dominoes, in which
    // case the ones with no colour yet are drawn short enough to disappear
    // behind it — see image-map/underlay.ts, which is the only thing about
    // images this shared drawing half knows. It is a height off the surface.
    const unpaintedTopZ = resolveUnpaintedTopZ(ddObjectId);

    // What each orientation needs, worked out once for the whole element
    // rather than per domino, and kept in a list indexed by the orientation's
    // value (ORIENTATIONS is in that order).
    const drawingByOrientation = ORIENTATIONS.map((orientation) => {
      const orientedSize = orientedDominoSize(size, orientation);
      // How much Expand stretches the box in each of the three directions,
      // indexed by ALONG, ACROSS and UP.
      const scaleByDirection: [number, number, number] = [
        (orientedSize.along + e.x0 + e.x1) / orientedSize.along,
        (orientedSize.across + e.y0 + e.y1) / orientedSize.across,
        (orientedSize.up + e.z0 + e.z1) / orientedSize.up,
      ];
      return {
        boxAxisRoles: BOX_AXIS_ROLES[orientation],
        boxAxisSigns: BOX_AXIS_SIGNS[orientation],
        scaleByDirection,
        // The center lifted so the domino's underside sits on the surface:
        // half the *grown* height, less whatever the element grew downward, or
        // an expanded domino sinks into the surface.
        centerLift: (orientedSize.up + e.z1 - e.z0) / 2,
        // The up-scale that brings an unpainted domino's top down to
        // unpaintedTopZ.
        unpaintedScaleUp: unpaintedTopZ === null ? 0 : unpaintedTopZ / orientedSize.up,
      };
    });

    // The tiles' faces, as drawn (grown by Expand's room, if the element has
    // any), while drawing tiles; see drawsTiles.
    const tileFaces = drawsTiles ? resolveDrawnDominoFaces(ddObjectId) : undefined;
    const tileDepth = coloringTileDepth(size);

    for (let i = 0; i < d.count; i++) {
      // White outline for a domino the user selected *or* one under a paint
      // brush's nib right now. The two are separate sets and mean different
      // things (see selectionStore), but they look identical on purpose: both
      // say "this is a domino you are about to act on".
      const isHighlighted =
        (selection?.selected.has(i) ?? false) || (brushHover?.has(i) ?? false);
      const colorId = d.colorIds[i];
      const isHidden = isHiddenColorId(colorId);

      // Exact equality is the whole test for "no colour yet" and needs no
      // masking: a hidden domino's value is at least HIDDEN_COLOR_FLAG, so it
      // can never equal 0 (see CLAUDE.md on the flag).
      const squashed = unpaintedTopZ !== null && colorId === 0;

      // Where the box's middle goes, in the <group>'s coordinates; how far
      // from the surface (or plane) it is is centerUp.
      let x: number;
      let y: number;
      let centerUp: number;

      if (tileFaces && i < tileFaces.count) {
        // ── A tile on the coloring plane, the shape of the domino's face ──
        // The face reaches left and right along its direction, down and up
        // across it (a quarter-turn counter-clockwise from it), and need not be
        // centered on its center.
        const faceDirectionX = tileFaces.directions[2 * i];
        const faceDirectionY = tileFaces.directions[2 * i + 1];
        const left = tileFaces.halfExtents[4 * i];
        const right = tileFaces.halfExtents[4 * i + 1];
        const down = tileFaces.halfExtents[4 * i + 2];
        const up = tileFaces.halfExtents[4 * i + 3];
        const shiftAlongFace = (right - left) / 2;
        const shiftAcrossFace = (up - down) / 2;
        x = tileFaces.centers[2 * i] + faceDirectionX * shiftAlongFace - faceDirectionY * shiftAcrossFace;
        y = tileFaces.centers[2 * i + 1] + faceDirectionY * shiftAlongFace + faceDirectionX * shiftAcrossFace;
        // Like a heck wall's flat domino: a squashed one is only shallower.
        const depth = squashed ? unpaintedTopZ! : tileDepth;
        centerUp = depth / 2;
        // How much each axis of the one-domino box (thickness, width, length)
        // is stretched: its thickness to the tile's depth, its width to the
        // face's span along its direction and its length to its span across.
        boxAxisScales[0] = depth / size.thickness;
        boxAxisScales[1] = (left + right) / size.width;
        boxAxisScales[2] = (down + up) / size.length;
        // Each of the box's three axes becomes one column of the matrix: the
        // direction it now points in, times how much it is stretched. The
        // thickness points out of the plane, the width along the face's
        // direction and the length across it. That is a turn and not a mirror
        // image (see BOX_AXIS_SIGNS), so nothing needs reversing.
        scratchMatrix.set(
          0, faceDirectionX * boxAxisScales[1], -faceDirectionY * boxAxisScales[2], x,
          0, faceDirectionY * boxAxisScales[1], faceDirectionX * boxAxisScales[2], y,
          boxAxisScales[0], 0, 0, centerUp,
          0, 0, 0, 1,
        );
        // The outline shader lays its box by an orientation and then turns it
        // to a direction, and FLAT turned to the quarter-turn from the face's
        // direction puts the box's length across the face and its width along
        // it (backwards along it, which makes no difference to lines).
        aOrientation.setX(i, ORIENTATION.FLAT);
        aDirection.setXY(i, -faceDirectionY, faceDirectionX);
      } else {
        // ── The domino itself, on its own surface ──
        const drawing = drawingByOrientation[d.orientations[i]] ?? drawingByOrientation[0];
        // Which way the domino faces: a unit vector along its direction, so it
        // is the cosine and sine of its turn. (1, 0) for a domino not turned.
        const directionX = d.directions[2 * i];
        const directionY = d.directions[2 * i + 1];
        // The Expand shift, turned to match: along the direction, then across it
        // (a quarter-turn counter-clockwise from it, (-directionY, directionX)).
        x = d.positions[3 * i] + directionX * shiftAlong - directionY * shiftAcross;
        y = d.positions[3 * i + 1] + directionY * shiftAlong + directionX * shiftAcross;
        const z = d.positions[3 * i + 2] + drawing.centerLift;

        // Only the height off the surface changes. Seen face-on, a squashed
        // domino covers exactly the same pixels — all that moves is where it
        // sits relative to the picture.
        const scaleUp = squashed ? drawing.unpaintedScaleUp : drawing.scaleByDirection[UP];
        centerUp = squashed ? unpaintedTopZ! / 2 : z;

        // The instance's matrix scales the one-domino box, lays it the way the
        // domino sits, turns it about the surface's perpendicular to face its
        // direction, and moves it into place, all in one. Each of the box's three
        // axes becomes one column of the matrix: the direction that axis now
        // points in (BOX_AXIS_ROLES), times how much it is stretched. Written
        // into scratchColumns, then out row by row (Matrix4.set takes it that
        // way).
        for (let boxAxis = 0; boxAxis < 3; boxAxis++) {
          const role = drawing.boxAxisRoles[boxAxis];
          const scale = role === UP ? scaleUp : drawing.scaleByDirection[role];
          // Backwards where BOX_AXIS_SIGNS says, so the box isn't inside out.
          writeRoleColumn(role, scale * drawing.boxAxisSigns[boxAxis], directionX, directionY, boxAxis);
          // The outline is lines, which have no inside, so its scale stays as is.
          boxAxisScales[boxAxis] = scale;
        }
        scratchMatrix.set(
          scratchColumns[0], scratchColumns[3], scratchColumns[6], x,
          scratchColumns[1], scratchColumns[4], scratchColumns[7], y,
          scratchColumns[2], scratchColumns[5], scratchColumns[8], centerUp,
          0, 0, 0, 1,
        );
        aOrientation.setX(i, d.orientations[i]);
        aDirection.setXY(i, directionX, directionY);
      }

      // Note the matrix is written at full size even when hidden: it's what the
      // raycaster reads, so collapsing it would make the domino unclickable
      // (see dominoFillMaterial).
      mesh.setMatrixAt(i, scratchMatrix);
      aVisible.setX(i, isHidden ? 0 : 1);

      // A hidden domino keeps its outline only while highlighted — that white box
      // over nothing is the sole way to see what you're about to unhide, and it
      // is equally the warning that a brush passing over is about to unhide and
      // paint it. The outline's scale is per axis of the box, before the shader
      // lays it by aOrientation.
      if (isHidden && !isHighlighted) {
        aScale.setXYZ(i, NO_OUTLINE_SCALE.x, NO_OUTLINE_SCALE.y, NO_OUTLINE_SCALE.z);
      } else {
        aScale.setXYZ(i, boxAxisScales[0], boxAxisScales[1], boxAxisScales[2]);
      }
      // The outline alone takes the bias; the fill stays put, so a highlighted
      // domino is never drawn at a different height than its neighbours. A hover
      // box needs it as much as a selection box does: without it the neighbours
      // above and right win the depth tie and the box renders as an "L".
      aOffset.setXYZ(
        i,
        x,
        y,
        isHighlighted ? centerUp + SELECTED_OUTLINE_Z_BIAS : centerUp,
      );
      // colorIds[i] is a live reference into the inventory (0 = unpainted);
      // rgbById[...] is undefined for both the sentinel and a since-deleted
      // entry, so both cases share the same DEFAULT_DOMINO_COLOR fallback.
      // Masking the hidden flag off is not strictly needed while hidden dominoes
      // are discarded outright — this color is never sampled — but it keeps
      // instanceColor correct by construction if they ever become a translucent
      // ghost instead. Not dead code.
      const rgb = rgbById[withoutHiddenColorId(colorId)] ?? DEFAULT_DOMINO_COLOR;
      // rgbById's bytes are sRGB (parsed straight from "#rrggbb" — see
      // color.ts), but Color.setRGB's default colorSpace is three's linear
      // working space, not sRGB. Passing SRGBColorSpace explicitly is what
      // makes setColorAt's output match the same hex rendered as CSS (e.g.
      // the inventory swatches) — omitting it silently treats the sRGB
      // bytes as already-linear, so the renderer's linear-to-sRGB output
      // conversion gamma-brightens them a second time (dark colors wash out
      // hardest, since sRGB encoding lifts near-zero values the most).
      scratchColor.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
      mesh.setColorAt(i, scratchColor);

      const outline = isHighlighted ? SELECTED_OUTLINE_COLOR : OUTLINE_COLOR;
      aOutlineColor.setXYZ(i, outline.r, outline.g, outline.b);
    }

    mesh.count = d.count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    // The box geometry's own bounds describe one domino at the origin, so without
    // this the whole field gets frustum-culled the moment that domino is
    // offscreen. InstancedMesh's version accounts for the instance matrices.
    mesh.computeBoundingSphere();

    aOffset.needsUpdate = true;
    aScale.needsUpdate = true;
    aDirection.needsUpdate = true;
    aOrientation.needsUpdate = true;
    aOutlineColor.needsUpdate = true;
    aVisible.needsUpdate = true;
    outlineGeometry.instanceCount = d.count;

    invalidate(); // frameloop="demand"
  }, [
    ddObjectId,
    version,
    selectionVersion,
    brushHoverVersion,
    rgbById,
    invalidate,
    outlineGeometry,
    fillGeometry,
    size,
    // Not read directly — they're what resolveDominoExpansion above reads, so
    // without them the Expand toggle would change nothing until something else
    // happened to bump one of the versions.
    dominoExpanded,
    dominoColoringId,
    ddObject,
    // Likewise for resolveUnpaintedTopZ: without this, switching a picture
    // between above and below (or showing and hiding it) would leave the
    // unpainted dominoes at whatever height they were last drawn at.
    // dominoColoringId, the resolver's other input, is already listed above.
    imageMap,
  ]);

  if (capacity === 0 || !surfacePlacement) return null;

  return (
    <group position={surfacePlacement.position} quaternion={surfacePlacement.turn}>
      {/* An InstancedMesh's count is fixed at construction, so a resized field
          needs a fresh one — hence keying on capacity. */}
      <instancedMesh
        key={`fill-${capacity}`}
        ref={meshRef}
        args={[undefined, undefined, capacity]}
        // Lets DominoColoringTool identify which field an intersected instance
        // belongs to via e.intersections (its raycast hits the whole scene).
        userData={{ ddObjectId }}
        geometry={fillGeometry}
        material={dominoFillMaterial}
      />
      {/* The instanced line geometry can't cheaply report a real bounding sphere
          (it's one domino at the origin plus per-instance offsets the CPU never
          sees), so opt it out of frustum culling rather than let it vanish. */}
      <lineSegments
        key={`outline-${capacity}`}
        geometry={outlineGeometry}
        material={outlineMaterial}
        frustumCulled={false}
      />
    </group>
  );
}