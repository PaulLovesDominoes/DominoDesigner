import { describe, expect, it } from "vitest";

import { createSeedInventory } from "../../../domino-inventory/object-model";
import { createDDObject, getDominoColorStorage } from "../../object-types/registry";
import type { BuildPlaneDDObject } from "../../object-types/buildPlane/object-model";
import type { FieldElementDDObject } from "../../object-types/fieldElement/object-model";
import type { DominoColorsByCell } from "../../dominoes/colorMemory";
import { HIDDEN_COLOR_FLAG } from "../../dominoes/object-model";
import { createEmptyBuildModel, type BuildModel } from "../object-model";
import { buildModelForElement } from "../elementSubtree";
import {
  BuildFileError,
  SCHEMA_VERSION,
  type BuildModelJson,
  type BuildModelJsonKind,
} from "./buildModelJson";
import { writeBuildModelJson } from "./writeBuildModelJson";
import { readBuildModelJson, toInventoryNumbers } from "./readBuildModelJson";

// ── A small design to write and read ──
//
// A build plane holding one field of 3 rows of 4 dominoes. originRow 1 means
// one row was added below the anchor and originDomino -2 that two dominoes were
// cut off on the left, so the field's rows are -1, 0 and 1, and its dominoes
// 2 to 5 — negative and positive indexes both.

const inventory = createSeedInventory();

function makeField(): FieldElementDDObject {
  return {
    ...(createDDObject("fieldElement", "DDO-2") as FieldElementDDObject),
    name: "Test field",
    rows: 3,
    dominoesPerRow: 4,
    originRow: 1,
    originDomino: -2,
  };
}

/** A color map for `field`, written row by row through the field's own storage. */
function colorsFor(field: FieldElementDDObject, rows: Record<number, number[]>) {
  const storage = getDominoColorStorage(field)!;
  const colorByCell: DominoColorsByCell = new Map();
  for (const [row, colors] of Object.entries(rows)) {
    storage.writeColorRun(colorByCell, [Number(row), 2], colors, colors.length);
  }
  return colorByCell;
}

function makeDesign(rows: Record<number, number[]>): BuildModel {
  const empty = createEmptyBuildModel();
  const plane = empty.ddObjects[empty.rootId] as BuildPlaneDDObject;
  const field = makeField();
  return {
    ...empty,
    ddObjects: {
      [plane.id]: { ...plane, color: "#C8B28A", children: [field.id] },
      [field.id]: field,
    },
    dominoColors: { [field.id]: colorsFor(field, rows) },
  };
}

/** Write, turn into text and back, as a real file would. */
function writeAsJson(design: BuildModel, kind: BuildModelJsonKind = "build"): BuildModelJson {
  return JSON.parse(JSON.stringify(writeBuildModelJson(design, inventory, kind)));
}

/** Each palette number to the same inventory number. */
const sameNumbers = (json: BuildModelJson) =>
  new Map(Object.keys(json.palette).map((key) => [Number(key), Number(key)]));

// ── Writing ──

describe("writeBuildModelJson", () => {
  const design = makeDesign({
    [-1]: [1, 1, 0, 3],
    0: [0, 0, 0, 0],
    1: [4, HIDDEN_COLOR_FLAG + 3, HIDDEN_COLOR_FLAG, 0],
  });
  const json = writeAsJson(design);

  it("writes the header and description", () => {
    expect(json.format).toBe("domino-design");
    expect(json.schemaVersion).toBe(SCHEMA_VERSION);
    expect(json.kind).toBe("build");
    expect(json.description.id).toBe(design.description.id);
    expect(json.description.software.name).toBe("Domino-Designer");
    expect(json.rootElement).toBe("DDO-1");
  });

  it("names the design after its root element", () => {
    expect(json.description.name).toBe(design.ddObjects["DDO-1"].name);
    expect(json.elements["DDO-1"].name).toBe(design.ddObjects["DDO-1"].name);
  });

  it("writes type names with dd:, a typeVersion, and hex without #", () => {
    expect(json.elements["DDO-1"]).toMatchObject({
      type: "dd:buildPlane",
      typeVersion: "1.0",
      color: "c8b28a",
      children: ["DDO-2"],
    });
    expect(json.elements["DDO-2"]).toMatchObject({
      type: "dd:fieldElement",
      typeVersion: "1.0",
      name: "Test field",
      formFactor: "dd:pro",
      originRow: 1,
      originDomino: -2,
    });
    expect(json.elements["DDO-2"]).not.toHaveProperty("id");
  });

  it("writes one run per row, leaves out an all-unassigned row, and writes hidden as -1", () => {
    expect(json.colors["DDO-2"]).toEqual({
      dimensions: ["row", "domino"],
      runs: [
        ["-1:2", [1, 1, 0, 3]],
        ["1:2", [4, -1, -1, 0]],
      ],
    });
  });

  it("lists exactly the colors used in the palette, by number", () => {
    expect(Object.keys(json.palette)).toEqual(["1", "3", "4"]);
    expect(json.palette["1"]).toEqual({
      gdcid: inventory[0].gdcid,
      name: "Black",
      hex: "1a1a1a",
      brand: "dd:other",
      material: "dd:plastic",
      finish: "dd:standard",
      formFactor: "dd:pro",
    });
  });

  it("writes a color deleted from the inventory as unassigned", () => {
    const withoutRed = inventory.filter((entry) => entry.inventoryNumber !== 3);
    const written = writeBuildModelJson(makeDesign({ 0: [3, 1, 3, 0] }), withoutRed, "build");
    expect(written.colors["DDO-2"].runs).toEqual([["0:2", [0, 1, 0, 0]]]);
    expect(Object.keys(written.palette)).toEqual(["1"]);
  });

  it("leaves out an element with no painted dominoes", () => {
    expect(writeAsJson(makeDesign({ 0: [0, 0, 0, 0] })).colors).toEqual({});
  });
});

// ── Reading ──

describe("readBuildModelJson", () => {
  it("gives back the design that was written", () => {
    const design = makeDesign({ [-1]: [1, 1, 0, 3], 1: [4, 0, 0, 11] });
    const json = writeAsJson(design);
    const read = toInventoryNumbers(readBuildModelJson(json), sameNumbers(json));

    expect(read.description).toEqual(design.description);
    expect(read.rootId).toBe(design.rootId);
    expect(read.ddObjects).toEqual({
      ...design.ddObjects,
      // The app's hex comes back lowercase.
      "DDO-1": { ...design.ddObjects["DDO-1"], color: "#c8b28a" },
    });
    expect(read.dominoColors).toEqual(design.dominoColors);
  });

  it("brings a hidden domino back hidden, with nothing underneath", () => {
    const json = writeAsJson(makeDesign({ 0: [HIDDEN_COLOR_FLAG + 3, 1, 0, 0] }));
    const read = toInventoryNumbers(readBuildModelJson(json), sameNumbers(json));
    const field = read.ddObjects["DDO-2"] as FieldElementDDObject;
    expect(read.dominoColors["DDO-2"]).toEqual(colorsFor(field, { 0: [HIDDEN_COLOR_FLAG, 1, 0, 0] }));
  });

  it("keeps the colors as palette numbers until they are converted", () => {
    const json = writeAsJson(makeDesign({ 0: [3, 0, 0, 0] }));
    const read = readBuildModelJson(json);
    expect(read.palette.get(3)).toMatchObject({ name: "Red", hex: "e80000" });
    expect(read).not.toHaveProperty("dominoColors");
  });

  it("reads a palette color's GDCID in its standard form", () => {
    const json = writeAsJson(makeDesign({ 0: [3, 0, 0, 0] }));
    json.palette["3"].gdcid = "gdcAbC123";
    expect(readBuildModelJson(json).palette.get(3)?.gdcid).toBe("GDCabc123");
  });

  it("accepts a palette color with no GDCID", () => {
    const json = writeAsJson(makeDesign({ 0: [3, 0, 0, 0] }));
    delete json.palette["3"].gdcid;
    expect(readBuildModelJson(json).palette.get(3)).not.toHaveProperty("gdcid");
  });

  it("gives the description's name to the root element", () => {
    // A file written before the name moved onto the build plane: the build's
    // name in the description, a placeholder on the plane.
    const json = writeAsJson(makeDesign({}));
    json.description.name = "My Build";
    json.elements["DDO-1"].name = "Build Plane";
    const read = readBuildModelJson(json);
    expect(read.kind).toBe("build");
    expect(read.ddObjects["DDO-1"].name).toBe("My Build");
  });

  it("reads a file from before the id prefix and origins, adding the prefix to its id", () => {
    // As the live site (v0.3.0) wrote them: an older schema, a bare id, no origins.
    const json = writeAsJson(makeDesign({}));
    json.schemaVersion = "0.1";
    json.description.id = "k3v9x0q2m7ab";
    const read = readBuildModelJson(json);
    expect(read.description.id).toBe("DDk3v9x0q2m7ab");
    expect(read.ddObjects["DDO-2"]).not.toHaveProperty("origin");
  });

  it("keeps an element's origin through a write and a read", () => {
    const design = makeDesign({});
    const origin = {
      designId: "DDp2t5y7u9s3ef",
      elementId: "DDO-7",
      elementName: "Spiral",
      buildName: "Maryland Domino Day",
      designer: "Someone Else",
      date: "2026-12-03T09:41:07.000Z",
    };
    design.ddObjects["DDO-2"] = { ...design.ddObjects["DDO-2"], origin };
    const json = writeAsJson(design);
    expect(json.elements["DDO-2"].origin).toEqual(origin);
    expect(readBuildModelJson(json).ddObjects["DDO-2"].origin).toEqual(origin);
  });

  it("keeps an element's rotation through a write and a read, and writes none for no turn", () => {
    const design = makeDesign({});
    design.ddObjects["DDO-2"] = { ...design.ddObjects["DDO-2"], rotation: 30 };
    const json = writeAsJson(design);
    expect(json.elements["DDO-2"].rotation).toBe(30);
    expect(json.elements["DDO-1"]).not.toHaveProperty("rotation");
    expect(readBuildModelJson(json).ddObjects["DDO-2"].rotation).toBe(30);
  });

  it("reads a rotation of more than a whole turn as what is left over, keeping its sign", () => {
    const json = writeAsJson(makeDesign({}));
    json.elements["DDO-2"].rotation = -45;
    expect(readBuildModelJson(json).ddObjects["DDO-2"].rotation).toBe(-45);
    json.elements["DDO-2"].rotation = -405;
    expect(readBuildModelJson(json).ddObjects["DDO-2"].rotation).toBe(-45);
    json.elements["DDO-2"].rotation = 360;
    expect(readBuildModelJson(json).ddObjects["DDO-2"]).not.toHaveProperty("rotation");
  });

  it("reads a file from before rotations, its elements unturned", () => {
    const json = writeAsJson(makeDesign({}));
    json.schemaVersion = "0.2";
    expect(readBuildModelJson(json).ddObjects["DDO-2"]).not.toHaveProperty("rotation");
  });

  it("reads a single element's file, the element as its root", () => {
    const design = makeDesign({ 0: [1, 0, 3, 0] });
    const json = writeAsJson(buildModelForElement(design, "DDO-2"), "element");
    expect(json.kind).toBe("element");
    expect(json.description.name).toBe("Test field");

    const read = toInventoryNumbers(readBuildModelJson(json), sameNumbers(json));
    expect(read.rootId).toBe("DDO-2");
    expect(Object.keys(read.ddObjects)).toEqual(["DDO-2"]);
    expect(read.ddObjects["DDO-2"]).toEqual(design.ddObjects["DDO-2"]);
    expect(read.dominoColors).toEqual(design.dominoColors);
  });
});

describe("toInventoryNumbers", () => {
  it("renumbers colors, keeps hidden dominoes hidden, and unassigns what the table lacks", () => {
    const json = writeAsJson(makeDesign({ 0: [1, 3, HIDDEN_COLOR_FLAG + 4, 4] }));
    // Palette 1 becomes inventory 7; 3 has no match; 4 is hidden in one place.
    const read = toInventoryNumbers(readBuildModelJson(json), new Map([[1, 7], [4, 9]]));
    const field = read.ddObjects["DDO-2"] as FieldElementDDObject;
    // The hidden domino's color underneath was dropped when written, so it
    // stays hidden over nothing.
    expect(read.dominoColors["DDO-2"]).toEqual(colorsFor(field, { 0: [7, 0, HIDDEN_COLOR_FLAG, 9] }));
  });
});

// ── Malformed input ──
//
// Each case takes a good JSON structure, breaks one thing, and expects a
// BuildFileError whose message says what is wrong.

describe("readBuildModelJson refuses malformed input", () => {
  const good = () => writeAsJson(makeDesign({ 0: [1, 3, 0, 4] }));
  // `any` on purpose: each case reaches into the raw structure to break it,
  // which the BuildModelJson type would rightly forbid.
  type Json = Record<string, any>;

  const cases: [string, (json: Json) => unknown, RegExp][] = [
    ["something that isn't a design", () => 42, /not a Domino Designer design/],
    ["a different format", (json) => ({ ...json, format: "other" }), /not a Domino Designer design/],
    ["a newer minor schema version", (json) => ({ ...json, schemaVersion: "0.99" }), /newer version/],
    ["a newer major schema version", (json) => ({ ...json, schemaVersion: "1.0" }), /newer version/],
    ["a malformed schema version", (json) => ({ ...json, schemaVersion: "1" }), /version like "1.0"/],
    ["an unknown kind", (json) => ({ ...json, kind: "palette" }), /"kind" must be "build" or "element"/],
    ["a missing description", (json) => ({ ...json, description: undefined }), /description is missing/],
    ["a bad element id", (json) => {
      json.elements["field-2"] = json.elements["DDO-2"];
      return json;
    }, /"field-2" is not an element id/],
    ["a type without dd:", (json) => {
      json.elements["DDO-2"].type = "fieldElement";
      return json;
    }, /doesn't know/],
    ["an unknown type", (json) => {
      json.elements["DDO-2"].type = "dd:spiral";
      return json;
    }, /doesn't know/],
    ["a newer minor typeVersion", (json) => {
      json.elements["DDO-2"].typeVersion = "1.1";
      return json;
    }, /DDO-2 was saved by a newer version/],
    ["an older major typeVersion with no upgrade", (json) => {
      json.elements["DDO-2"].typeVersion = "0.9";
      return json;
    }, /older version/],
    ["a bad property field", (json) => {
      json.elements["DDO-2"].rows = 2.5;
      return json;
    }, /DDO-2: "rows" must be a whole number of 0 or more/],
    ["an origin that isn't a record", (json) => {
      json.elements["DDO-2"].origin = "from somewhere";
      return json;
    }, /DDO-2's origin is not in the expected form/],
    ["an origin missing a field", (json) => {
      json.elements["DDO-2"].origin = { designId: "DDabc", elementId: "DDO-3" };
      return json;
    }, /DDO-2's origin/],
    ["a rotation that isn't a number", (json) => {
      json.elements["DDO-2"].rotation = "30";
      return json;
    }, /DDO-2's rotation is not a number/],
    ["an unknown form factor", (json) => {
      json.elements["DDO-2"].formFactor = "dd:giant";
      return json;
    }, /"formFactor" must be one of/],
    ["a hex color with #", (json) => {
      json.elements["DDO-1"].color = "#c8b28a";
      return json;
    }, /six hexadecimal digits/],
    ["a missing root element", (json) => ({ ...json, rootElement: "DDO-9" }), /root element, DDO-9/],
    ["a missing child", (json) => {
      json.elements["DDO-1"].children = ["DDO-2", "DDO-5"];
      return json;
    }, /lists DDO-5 among its children/],
    ["an element listed twice", (json) => {
      json.elements["DDO-1"].children = ["DDO-2", "DDO-2"];
      return json;
    }, /DDO-2 appears more than once/],
    ["an element outside the tree", (json) => {
      json.elements["DDO-1"].children = [];
      return json;
    }, /DDO-2 isn't part of the design's tree/],
    ["a palette key that isn't a whole number", (json) => {
      json.palette["x"] = json.palette["1"];
      return json;
    }, /"x" is not a palette number/],
    ["a palette key with a leading zero", (json) => {
      json.palette["03"] = json.palette["3"];
      return json;
    }, /"03" is not a palette number/],
    ["a GDCID without GDC", (json) => {
      json.palette["1"].gdcid = "XYZ123";
      return json;
    }, /must be a Global Domino Color ID/],
    ["a GDCID that isn't text", (json) => {
      json.palette["1"].gdcid = 7;
      return json;
    }, /must be a Global Domino Color ID/],
    ["a color not in the palette", (json) => {
      delete json.palette["4"];
      return json;
    }, /DDO-2 uses color 4, which isn't in the palette/],
    ["colors for a missing element", (json) => {
      json.colors["DDO-7"] = json.colors["DDO-2"];
      return json;
    }, /colors for DDO-7, which isn't in the file/],
    ["colors for an element with no dominoes", (json) => {
      json.colors["DDO-1"] = json.colors["DDO-2"];
      return json;
    }, /colors for DDO-1, which has no dominoes/],
    ["the wrong dimensions", (json) => {
      json.colors["DDO-2"].dimensions = ["domino", "row"];
      return json;
    }, /must have the dimensions \["row","domino"\]/],
    ["a run start with too few values", (json) => {
      json.colors["DDO-2"].runs[0][0] = "0";
      return json;
    }, /starting at "0", which is not a domino's position/],
    ["a run start that isn't numbers", (json) => {
      json.colors["DDO-2"].runs[0][0] = "0:a";
      return json;
    }, /starting at "0:a"/],
  ];

  it.each(cases)("refuses %s", (_label, breakIt, message) => {
    const broken = breakIt(good());
    expect(() => readBuildModelJson(broken)).toThrow(BuildFileError);
    expect(() => readBuildModelJson(broken)).toThrow(message);
  });
});
