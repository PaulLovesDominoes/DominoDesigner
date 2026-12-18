import { hexToRgbBytes } from "../utils/color";
import { perceptualOklabDistance } from "../build-designer/domino-coloring/color-distance/perceptualOklab";

/**
 * How near two colors must be to count as "close": the furthest apart they can
 * be, in OKLab (the image-mapping default, so "near" means the same thing
 * there), and still be treated as the same color without the user picking.
 * Tuned by eye.
 *
 * Read by a build import's palette matching (build-model/file/matchPalette.ts)
 * and by an inventory CSV upload's id check (inventoryCsv.ts), so the two agree
 * on what "near" means.
 */
export const CLOSE_COLOR_DISTANCE = 0.09;

/** True when two "#rrggbb" colors are within CLOSE_COLOR_DISTANCE of each other. */
export function colorsAreClose(firstHex: string, secondHex: string): boolean {
  const firstInOklab = perceptualOklabDistance.sample(...hexToRgbBytes(firstHex));
  const secondInOklab = perceptualOklabDistance.sample(...hexToRgbBytes(secondHex));
  // The metric hands back the distance squared (it never takes the square
  // root, which can't change which color is nearest), so the threshold is
  // squared to match.
  const squaredDistance = perceptualOklabDistance.distanceTo(
    { inventoryNumber: 0, ...firstInOklab },
    secondInOklab,
  );
  return squaredDistance <= CLOSE_COLOR_DISTANCE ** 2;
}
