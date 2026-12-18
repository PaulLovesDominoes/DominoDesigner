/** Parses "#rrggbb" (case-insensitive) into 0-255 byte triples. */
export function hexToRgbBytes(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

/** The inverse of hexToRgbBytes: 0-255 byte triples back into lowercase "#rrggbb". */
export function rgbBytesToHex(rgb: readonly [number, number, number]): string {
  return `#${rgb.map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * "#rrggbb", lowercase, from a colour as a person wrote or typed it, or null
 * if it isn't one. Lowercase "#rrggbb" is the one shape the rest of the app
 * speaks.
 *
 * Accepts the six-digit form with or without its "#", and — unless
 * `allowShorthand` is false — the three-digit shorthand where each digit
 * stands for a doubled pair ("#f0c" is "#ff00cc"). A file may well use the
 * shorthand; a box being typed in turns it off, since "333" is usually a step
 * on the way to "333333" and taking it would flash the colour.
 */
export function parseHexColor(text: string, { allowShorthand = true } = {}): string | null {
  const digits = text.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(digits)) return `#${digits}`;
  if (allowShorthand && /^[0-9a-f]{3}$/.test(digits)) {
    return `#${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}`;
  }
  return null;
}

/**
 * YIQ perceived-brightness heuristic: which of black/white reads better on
 * top of `hex`. Good enough for "black lettering on light swatches, white on
 * dark" without full WCAG contrast-ratio math.
 */
export function readableTextColor(hex: string): "#000000" | "#ffffff" {
  const [r, g, b] = hexToRgbBytes(hex);
  return (r * 299 + g * 587 + b * 114) / 1000 >= 128 ? "#000000" : "#ffffff";
}