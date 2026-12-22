import { describe, expect, it } from "vitest";

import { averagePatchSample } from "./average";
import { dominantPatchSample } from "./dominant";
import {
  resolvePatchBounds,
  resolveTurnedPatchBounds,
  rowFirstX,
  rowLastX,
  type PatchBounds,
} from "./patchBounds";

/**
 * A stand-in for the browser's ImageData, which plain Node doesn't have: the
 * width, the height and the RGBA bytes are all a patch or a sampler reads.
 * Every pixel starts opaque black.
 */
function fakeImage(width: number, height: number): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel++) data[4 * pixel + 3] = 255;
  return { width, height, data } as unknown as ImageData;
}

/** Paints one pixel a colour. */
function paintPixel(image: ImageData, x: number, y: number, [r, g, b]: [number, number, number]) {
  const offset = (y * image.width + x) * 4;
  image.data[offset] = r;
  image.data[offset + 1] = g;
  image.data[offset + 2] = b;
}

/** Every pixel a patch reads, as "x,y" strings. */
function pixelsOf(bounds: PatchBounds): Set<string> {
  const pixels = new Set<string>();
  for (let y = bounds.firstY; y <= bounds.lastY; y++) {
    for (let x = rowFirstX(bounds, y); x <= rowLastX(bounds, y); x++) pixels.add(`${x},${y}`);
  }
  return pixels;
}

describe("a turned patch", () => {
  const image = fakeImage(20, 20);

  it("reads the pixels a square-on rectangle covers, like an ordinary patch", () => {
    // From (2, 3) to (6, 8), given as corners round it.
    const turned = resolveTurnedPatchBounds(image, [2, 3, 6, 3, 6, 8, 2, 8])!;
    const ordinary = resolvePatchBounds(image, 2, 3, 6, 8)!;
    expect(pixelsOf(turned)).toEqual(pixelsOf(ordinary));
  });

  it("reads only the pixels whose centers are inside a diamond", () => {
    // A diamond centered on (10, 10), reaching 3 pixels each way.
    const bounds = resolveTurnedPatchBounds(image, [10, 7, 13, 10, 10, 13, 7, 10])!;
    const pixels = pixelsOf(bounds);
    // Each pixel's center is (x + 0.5, y + 0.5); it is inside when its distance
    // across plus its distance down from the diamond's center is at most 3.
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 20; x++) {
        const inside = Math.abs(x + 0.5 - 10) + Math.abs(y + 0.5 - 10) <= 3;
        expect(pixels.has(`${x},${y}`)).toBe(inside);
      }
    }
  });

  it("reads the one pixel under its middle when too small to hold a pixel center", () => {
    const bounds = resolveTurnedPatchBounds(image, [4.1, 4.2, 4.3, 4.1, 4.4, 4.3, 4.2, 4.4])!;
    expect(pixelsOf(bounds)).toEqual(new Set(["4,4"]));
  });

  it("keeps to the image when it hangs off the edge", () => {
    // A diamond centered on the image's top-left corner.
    const bounds = resolveTurnedPatchBounds(image, [-3, 0, 0, -3, 3, 0, 0, 3])!;
    const pixels = pixelsOf(bounds);
    for (const pixel of pixels) {
      const [x, y] = pixel.split(",").map(Number);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
    }
    expect(pixels.has("0,0")).toBe(true);
  });

  it("misses an image it doesn't reach", () => {
    expect(resolveTurnedPatchBounds(image, [30, 30, 33, 30, 33, 33, 30, 33])).toBeNull();
  });
});

describe("sampling a turned patch", () => {
  it("leaves out the pixels outside the domino", () => {
    // A white diamond on black, with a red pixel in a corner of the box holding
    // the diamond but outside the diamond itself.
    const image = fakeImage(20, 20);
    const bounds = resolveTurnedPatchBounds(image, [10, 7, 13, 10, 10, 13, 7, 10])!;
    for (const pixel of pixelsOf(bounds)) {
      const [x, y] = pixel.split(",").map(Number);
      paintPixel(image, x, y, [255, 255, 255]);
    }
    paintPixel(image, 7, 7, [255, 0, 0]);

    expect(averagePatchSample.sample(image, bounds)).toEqual({ r: 255, g: 255, b: 255 });
    expect(dominantPatchSample.sample(image, bounds)).toEqual({ r: 255, g: 255, b: 255 });
  });
});
