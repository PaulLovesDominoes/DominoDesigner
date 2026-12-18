import { describe, expect, it } from "vitest";

import { parseHexColor } from "./color";

describe("parseHexColor", () => {
  it("reads six digits with or without the #, as lowercase #rrggbb", () => {
    expect(parseHexColor("#33AA99")).toBe("#33aa99");
    expect(parseHexColor("33aa99")).toBe("#33aa99");
    expect(parseHexColor("  333333 ")).toBe("#333333");
  });

  it("reads the three-digit shorthand unless told not to", () => {
    expect(parseHexColor("#f0c")).toBe("#ff00cc");
    expect(parseHexColor("f0c", { allowShorthand: false })).toBeNull();
  });

  it("refuses anything else", () => {
    expect(parseHexColor("")).toBeNull();
    expect(parseHexColor("#12345")).toBeNull();
    expect(parseHexColor("red")).toBeNull();
  });
});
