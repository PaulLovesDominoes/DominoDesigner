import * as THREE from "three";

/**
 * Pushes a filled surface's faces a little away from the camera before the
 * depth test, so the outlines drawn on them always win. The depth test is the
 * GPU's per-pixel check of which surface is nearest; an outline lies exactly on
 * the edges of the faces it outlines, so without a push the two tie and which
 * one shows is down to chance. Where dominoes touch, a whole shared edge then
 * disappears and the dominoes blend into one block.
 *
 * ## Why not WebGL's own polygonOffset
 *
 * polygonOffset does the same job, but its push has no ceiling. Its useful
 * part grows with how steeply a face is seen and with how much of the scene
 * one pixel covers — it has to, because in a tilted view a face's depth changes
 * across each pixel, and on one side of an edge the face is nearer than the
 * line by up to half a pixel's worth of that change. But zoomed out on a tilted
 * view the push reaches tens of millimeters, carrying a face behind things
 * that are really in front of it: a heck wall's board, seen from behind, let
 * the dominoes on its other side show through.
 *
 * So the push here is worked out the same way and then capped at
 * MAX_DEPTH_PUSH_MM, less than any real gap between two surfaces in a build
 * (the thinnest domino is thicker). Plus MIN_DEPTH_PUSH_MM always, for a face
 * seen exactly face-on, which has no slope but still ties with its edges.
 *
 * ## How
 *
 * The fragment shader — the GPU program that works out each pixel's color —
 * writes the pixel's depth itself (gl_FragDepth) instead of leaving it as
 * drawn. `fwidth` gives how much the depth changes from one pixel to the next,
 * which is the slope term. The cap is in millimeters, so it is turned into the
 * depth buffer's own units through the camera's projection: for this canvas's
 * orthographic camera, depth runs evenly from the near plane to the far plane,
 * so one millimeter is the same amount everywhere.
 *
 * Writing the depth costs the GPU one shortcut — it can no longer skip
 * coloring a pixel it already knows is hidden — which is cheap for the
 * unlit, single-color faces this is used on.
 */

/** The most a face is ever pushed back, in mm. Less than the thinnest domino. */
const MAX_DEPTH_PUSH_MM = 1;
/** The least a face is pushed back, in mm, for a face seen exactly face-on. */
const MIN_DEPTH_PUSH_MM = 0.01;

/**
 * Adds the capped push to a material's shaders. Call from the material's
 * onBeforeCompile, the hook three.js runs just before turning a material into
 * a GPU program, which hands over the program's text to be edited. Written
 * against MeshBasicMaterial's shaders, the only ones the Build Designer's
 * filled surfaces use.
 */
export function addFillDepthPush(shader: Parameters<THREE.Material["onBeforeCompile"]>[0]) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying float vDepthPerMm;")
    // How far the depth buffer's value moves for each millimeter away from the
    // camera: element [2][2] of an orthographic projection is −2 / (far − near),
    // and the depth buffer holds half of what that measures.
    .replace(
      "#include <project_vertex>",
      "#include <project_vertex>\nvDepthPerMm = -0.5 * projectionMatrix[2][2];",
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying float vDepthPerMm;")
    // Last in MeshBasicMaterial's fragment shader, so the color is settled.
    .replace(
      "#include <dithering_fragment>",
      [
        "#include <dithering_fragment>",
        "float depthPush = min(fwidth(gl_FragCoord.z), " + MAX_DEPTH_PUSH_MM.toFixed(4) + " * vDepthPerMm)",
        "  + " + MIN_DEPTH_PUSH_MM.toFixed(4) + " * vDepthPerMm;",
        "gl_FragDepth = min(gl_FragCoord.z + depthPush, 1.0);",
      ].join("\n"),
    );
}
