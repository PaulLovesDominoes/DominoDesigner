import { describe, expect, it } from "vitest";

import { listInWords } from "./listInWords";

describe("listInWords", () => {
  it("joins names as a sentence would", () => {
    expect(listInWords([])).toBe("");
    expect(listInWords(["Red"])).toBe("Red");
    expect(listInWords(["Red", "Blue"])).toBe("Red and Blue");
    expect(listInWords(["Red", "Blue", "Green"])).toBe("Red, Blue and Green");
  });

  it("counts the names past the limit", () => {
    expect(listInWords(["A", "B", "C", "D", "E"], 2)).toBe("A, B and 3 more");
  });

  it("names the last one rather than saying 1 more", () => {
    expect(listInWords(["A", "B", "C"], 2)).toBe("A, B and C");
  });
});
