import { describe, expect, it } from "vitest";

import { BuildFileError } from "./buildModelJson";
import { buildModelFileName, decodeBuildModelFile, encodeBuildModelFile } from "./buildModelFile";

const sampleJson = { format: "domino-design", palette: { "1": { name: "Rød" } }, list: [1, 2, 3] };

describe("encodeBuildModelFile and decodeBuildModelFile", () => {
  it("give back what was written", async () => {
    const file = encodeBuildModelFile(sampleJson);
    expect(decodeBuildModelFile(await file.arrayBuffer())).toEqual(sampleJson);
  });

  it("lay out everything but a list of numbers as JSON.stringify indents it", async () => {
    const withoutNumberLists = {
      format: "domino-design",
      palette: { "1": { name: "Rød", gdcid: undefined } },
      dimensions: ["row", "domino"],
      empty: { list: [], object: {} },
      flags: [true, null],
    };
    const fileText = await encodeBuildModelFile(withoutNumberLists).text();
    expect(fileText).toBe(JSON.stringify(withoutNumberLists, null, 2) + "\n");
  });

  it("write a list of numbers twenty to a line", async () => {
    // A color run as the file holds one: its start, then 45 palette numbers.
    const paletteNumbers = Array.from({ length: 45 }, (_, index) => (index % 3) - 1);
    const fileText = await encodeBuildModelFile({ runs: [["0:0", paletteNumbers]] }).text();

    const numbersOnLine = (from: number, to: number) => paletteNumbers.slice(from, to).join(", ");
    expect(fileText).toBe(
      [
        "{",
        '  "runs": [',
        "    [",
        '      "0:0",',
        "      [",
        `        ${numbersOnLine(0, 20)},`,
        `        ${numbersOnLine(20, 40)},`,
        `        ${numbersOnLine(40, 45)}`,
        "      ]",
        "    ]",
        "  ]",
        "}",
        "",
      ].join("\n"),
    );
    expect(JSON.parse(fileText)).toEqual({ runs: [["0:0", paletteNumbers]] });
  });

  it("refuse something that isn't JSON", () => {
    const garbage = new TextEncoder().encode("this is not json");
    expect(() => decodeBuildModelFile(garbage.buffer)).toThrow(BuildFileError);
  });

  it("refuse bytes that aren't text", () => {
    const notText = new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]);
    expect(() => decodeBuildModelFile(notText.buffer)).toThrow(BuildFileError);
  });
});

describe("buildModelFileName", () => {
  it("makes a safe name ending .json", () => {
    expect(buildModelFileName('My "best": build')).toBe("My best build.json");
  });
});
