import type { DDObject } from "../../object-types/registry";
import type { DominoData } from "../../dominoes/object-model";
import {
  dominoFootprintFaces,
  newFaceHalfExtents,
  readFaceHalfExtents,
} from "../../dominoes/faces";
import { imageOriginFor, imageSurfaceRect, type DominoImageMap } from "./object-model";
import { footprintBounds, footprintTouchesRect } from "../../../utils/orientedRect";

/**
 * Which dominoes a picture actually lies over.
 *
 * Two callers, and they must agree: mapping.ts, which reads a patch of picture
 * per domino, and the panel, which tells the user how many dominoes a run will
 * fill before they press the button. A count that disagreed with the run would
 * be worse than no count at all.
 */

/**
 * Builds a test for "does the picture reach this domino", or returns undefined
 * when the element has no footprint or nowhere to put a picture.
 *
 * Everything the test needs is worked out once, here, and the returned function
 * is then a few comparisons per domino — which matters, since it is run over
 * every domino in the field.
 *
 * ---- What this agrees with the run about, and what it does not ----
 *
 * The **geometry is exact**, not an approximation. For a domino square to the
 * axes, mapping.ts decides it is out of reach when resolvePatchBounds returns
 * null, and that test — once the millimetres-to-pixels factors are cancelled
 * out — is precisely the overlap test below. resolvePatchBounds does round each
 * patch outward to whole pixels, but only *after* deciding whether it overlaps
 * at all, so the rounding chooses which pixels get read and never which dominoes
 * get reached. For a domino turned at an angle, mapping.ts runs this same
 * turned-footprint test itself before reading, and a turned patch that reaches
 * the picture always reads at least one pixel.
 *
 * What this does **not** know about is **transparency**. Every patch sampler
 * returns null for a patch less than MIN_OPAQUE_FRACTION opaque, so a run leaves
 * that domino unassigned; this is pure geometry and never reads a pixel. For a
 * photograph the two agree exactly. For artwork on a transparent background they
 * can differ a great deal — a wordmark on a wide canvas covers most dominoes by
 * rectangle and colours only the ones under the ink.
 *
 * That is a deliberate limit rather than an oversight. Knowing which patches are
 * opaque enough means summing alpha over every pixel of every patch, which is
 * the picture's whole pixel buffer — affordable once, but this is recomputed
 * while the picture is being dragged.
 */
export function makeDominoUnderImageTest(
  ddObject: DDObject,
  image: DominoImageMap,
  data: DominoData,
): ((flatIndex: number) => boolean) | undefined {
  const origin = imageOriginFor(ddObject);
  if (!origin) return undefined;

  const rect = imageSurfaceRect(image, origin);
  if (rect.width <= 0 || rect.height <= 0) return undefined;

  // How much of the coloring plane each domino owns: its face plus the room its
  // element gives it, the same faces mapping.ts samples (dominoes/faces.ts).
  const faces = dominoFootprintFaces(ddObject, data);
  // Each domino's half-extents are read into this one object in turn.
  const half = newFaceHalfExtents();
  const pictureRect = {
    minX: rect.x,
    maxX: rect.x + rect.width,
    minY: rect.y,
    maxY: rect.y + rect.height,
  };

  return (flatIndex: number) => {
    if (flatIndex >= faces.count) return false;
    // The faces are in the element's surface coordinates, the same space the
    // picture's rectangle is in, so they compare directly.
    const centerX = faces.centers[2 * flatIndex];
    const centerY = faces.centers[2 * flatIndex + 1];
    const directionX = faces.directions[2 * flatIndex];
    const directionY = faces.directions[2 * flatIndex + 1];
    readFaceHalfExtents(faces, flatIndex, half);

    // Turned at an angle: the turned footprint against the picture, which is
    // the test mapping.ts runs before reading a turned patch.
    if (directionX !== 0 && directionY !== 0) {
      return footprintTouchesRect(centerX, centerY, directionX, directionY, half, pictureRect);
    }
    // Square to the axes: the footprint is its own bounds, and the overlap is
    // strict, matching resolvePatchBounds' own test for a miss.
    const footprint = footprintBounds(centerX, centerY, directionX, directionY, half);
    return (
      footprint.maxX > pictureRect.minX &&
      footprint.minX < pictureRect.maxX &&
      footprint.maxY > pictureRect.minY &&
      footprint.minY < pictureRect.maxY
    );
  };
}