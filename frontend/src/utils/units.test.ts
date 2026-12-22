import { describe, expect, it } from "vitest";

import { formatArea, formatLength, inchesAndFraction, toMm } from "./units";

describe("formatLength", () => {
  it("writes metres to the centimetre, always with two decimals", () => {
    expect(formatLength(2400, "m")).toBe("2.40 m");
    expect(formatLength(1234.5, "m")).toBe("1.23 m");
  });

  it("writes millimetres whole", () => {
    expect(formatLength(2400.4, "mm")).toBe("2400 mm");
  });

  it("writes inches with eighths in lowest terms", () => {
    expect(formatLength(toMm(87, "in"), "in")).toBe('87"');
    expect(formatLength(toMm(87.375, "in"), "in")).toBe('87 3/8"');
    expect(formatLength(toMm(87.5, "in"), "in")).toBe('87 1/2"');
    expect(formatLength(toMm(87.25, "in"), "in")).toBe('87 1/4"');
    expect(formatLength(toMm(0.125, "in"), "in")).toBe('1/8"');
  });

  it("rounds to the nearest eighth of an inch", () => {
    // A sixteenth and a bit rounds up to an eighth; less than a sixteenth rounds down.
    expect(formatLength(toMm(10.07, "in"), "in")).toBe('10 1/8"');
    expect(formatLength(toMm(10.05, "in"), "in")).toBe('10"');
  });

  it("writes feet as feet, inches and eighths", () => {
    expect(formatLength(toMm(7 * 12 + 3.5, "in"), "ft")).toBe(`7' 3 1/2"`);
    expect(formatLength(toMm(8, "ft"), "ft")).toBe(`8' 0"`);
    expect(formatLength(toMm(0.75, "in"), "ft")).toBe(`0' 3/4"`);
  });

  it("carries a length a hair under a whole foot up to the next foot", () => {
    expect(formatLength(toMm(8, "ft") - 0.5, "ft")).toBe(`8' 0"`);
  });
});

describe("inchesAndFraction", () => {
  it("writes inches and eighths with no inch mark", () => {
    expect(inchesAndFraction(toMm(17.375, "in"))).toBe("17 3/8");
    expect(inchesAndFraction(toMm(4, "in"))).toBe("4");
    expect(inchesAndFraction(toMm(0.5, "in"))).toBe("1/2");
  });
});

describe("formatArea", () => {
  it("writes square metres and square feet to two decimals", () => {
    expect(formatArea(2400 * 1500, "m")).toBe("3.60 m²");
    expect(formatArea(toMm(8, "ft") * toMm(4, "ft"), "ft")).toBe("32.00 ft²");
  });

  it("writes square inches and square millimetres whole", () => {
    expect(formatArea(toMm(10, "in") * toMm(12, "in"), "in")).toBe("120 in²");
    expect(formatArea(100 * 200, "mm")).toBe("20000 mm²");
  });
});
