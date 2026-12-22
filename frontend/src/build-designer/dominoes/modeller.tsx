import { useEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

import type { Position } from "../../types";
import type { DominoSize } from "../../form-factors/base";
import { DEFAULT_FORM_FACTOR_ID, getFormFactorSize } from "../../form-factors/registry";
import type { DDObjectId } from "../object-types/base";
import { getDominoSize } from "../object-types/registry";
import { useDominoDataStore } from "./store";
import { useDominoSelectionStore } from "./selectionStore";
import { useColorLookupStore } from "../../domino-inventory/colorLookupStore";
import {
  DEFAULT_DOMINO_COLOR,
  isHiddenColorId,
  withoutHiddenColorId,
} from "./object-model";
import { resolveDominoExpansion } from "./expansion";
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
// instance from its aOffset/aScale/aDirection attributes (three has no
// instanced-line transform of its own) and to color it per-instance via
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
      "#include <common>\nattribute vec3 aOffset;\nattribute vec3 aScale;\nattribute vec2 aDirection;\nattribute vec3 aOutlineColor;\nvarying vec3 vOutlineColor;",
    )
    // Replaces the stock `vec3 transformed = vec3( position );`. Each corner of
    // the one-domino outline is scaled, then turned about the vertical axis to
    // face the domino's direction (a unit vector, so its x and y are the cosine
    // and sine of the turn), then moved to the domino's place.
    .replace(
      "#include <begin_vertex>",
      [
        "vec3 scaled = position * aScale;",
        "vec3 transformed = vec3(",
        "  aDirection.x * scaled.x - aDirection.y * scaled.y,",
        "  aDirection.y * scaled.x + aDirection.x * scaled.y,",
        "  scaled.z) + aOffset;",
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
// polygonOffset pushes the fill away from the camera so the outline wins every
// depth tie against it — see the outline's own note about coincident edges.
const dominoFillMaterial = new THREE.MeshBasicMaterial({
  polygonOffset: true,
  polygonOffsetFactor: 1,
  polygonOffsetUnits: 1,
});
dominoFillMaterial.onBeforeCompile = (shader) => {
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
 * Draws the dominoes stored under `ddObjectId`, positioned at the parent
 * element's `position`. Subscribes to the store's version counter (the buffers
 * mutate in place, so the version — not the buffer reference — is the change
 * signal) and re-copies the columns across whenever it bumps.
 */
export function DominoModeller({
  ddObjectId,
  position,
}: {
  ddObjectId: DDObjectId;
  position: Position;
}) {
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
    const aOutlineColor = outlineGeometry.getAttribute(
      "aOutlineColor",
    ) as THREE.InstancedBufferAttribute;
    const aVisible = fillGeometry.getAttribute("aVisible") as THREE.InstancedBufferAttribute;

    // Uniform across the whole element, so resolved once rather than per domino.
    const e = resolveDominoExpansion(ddObjectId);
    const sx = (size.thickness + e.x0 + e.x1) / size.thickness;
    const sy = (size.width + e.y0 + e.y1) / size.width;
    const sz = (size.length + e.z0 + e.z1) / size.length;
    // Both geometries are centered on their origin, so growing by different
    // amounts on opposite faces is a scale plus a shift of the center. The
    // shift is in the domino's own terms (along its thickness, across its
    // width), so it is turned with each domino below.
    const shiftAlong = (e.x1 - e.x0) / 2;
    const shiftAcross = (e.y1 - e.y0) / 2;

    // Non-null while a picture is being shown *behind* the dominoes, in which
    // case the ones with no colour yet are drawn short enough to disappear
    // behind it — see image-map/underlay.ts, which is the only thing about
    // images this shared drawing half knows.
    const unpaintedTopZ = resolveUnpaintedTopZ(ddObjectId);
    const unpaintedScaleZ = unpaintedTopZ === null ? 0 : unpaintedTopZ / size.length;

    for (let i = 0; i < d.count; i++) {
      // Which way the domino faces: a unit vector along its thickness, so it
      // is the cosine and sine of its turn. (1, 0) for a domino not turned.
      const directionX = d.directions[2 * i];
      const directionY = d.directions[2 * i + 1];
      // The Expand shift, turned to match: along the direction, then across it
      // (a quarter-turn counter-clockwise from it, (-directionY, directionX)).
      const x = d.positions[3 * i] + directionX * shiftAlong - directionY * shiftAcross;
      const y = d.positions[3 * i + 1] + directionY * shiftAlong + directionX * shiftAcross;
      // STANDING this version, so turned only about the vertical axis — and the
      // center lifted so the base sits on the build plane at z = 0. Half the
      // *grown* length, less whatever the element grew downward, or an expanded
      // domino sinks through the plane.
      const z = d.positions[3 * i + 2] + (size.length + e.z1 - e.z0) / 2;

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
      // Only the height changes. The camera is orthographic and top-down, so a
      // squashed domino covers exactly the same pixels — all that moves is where
      // it sits relative to the picture.
      const dominoScaleZ = squashed ? unpaintedScaleZ : sz;
      const dominocenterZ = squashed ? unpaintedTopZ! / 2 : z;

      // The instance's matrix scales the one-domino box, turns it about the
      // vertical axis to face its direction, and moves it into place, all in
      // one. Written out directly (Matrix4.set takes it row by row) rather
      // than built from three make* calls, each of which would reset the
      // matrix; the turn's cosine and sine are just the direction's x and y.
      // Note the matrix is written at full size even when hidden: it's what
      // the raycaster reads, so collapsing it would make the domino
      // unclickable (see dominoFillMaterial).
      scratchMatrix.set(
        directionX * sx, -directionY * sy, 0, x,
        directionY * sx, directionX * sy, 0, y,
        0, 0, dominoScaleZ, dominocenterZ,
        0, 0, 0, 1,
      );
      mesh.setMatrixAt(i, scratchMatrix);
      aVisible.setX(i, isHidden ? 0 : 1);

      // A hidden domino keeps its outline only while highlighted — that white box
      // over nothing is the sole way to see what you're about to unhide, and it
      // is equally the warning that a brush passing over is about to unhide and
      // paint it.
      const outlineScale =
        isHidden && !isHighlighted ? NO_OUTLINE_SCALE : { x: sx, y: sy, z: dominoScaleZ };
      aScale.setXYZ(i, outlineScale.x, outlineScale.y, outlineScale.z);
      aDirection.setXY(i, directionX, directionY);
      // The outline alone takes the bias; the fill stays put, so a highlighted
      // domino is never drawn at a different height than its neighbours. A hover
      // box needs it as much as a selection box does: without it the neighbours
      // above and right win the depth tie and the box renders as an "L".
      aOffset.setXYZ(
        i,
        x,
        y,
        isHighlighted ? dominocenterZ + SELECTED_OUTLINE_Z_BIAS : dominocenterZ,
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

  if (capacity === 0) return null;

  return (
    <group position={[position.x, position.y, 0]}>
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