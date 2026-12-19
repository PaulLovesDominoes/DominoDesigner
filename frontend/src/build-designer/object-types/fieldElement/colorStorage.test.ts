import { describe, expect, it } from "vitest";

import {
  applyDDObjectBounds,
  createDDObject,
  getDDObjectBounds,
  getDominoCellId,
  getDominoColorStorage,
  getDominoRowCol,
} from "../registry";
import type { DominoColorsByCell } from "../../dominoes/colorMemory";
import { HIDDEN_COLOR_FLAG } from "../../dominoes/object-model";
import { fieldDominoSize, gridBaseLocal, pitchX, pitchY, type FieldElementDDObject } from "./object-model";

// A field's colors are saved, in a file and in browser storage alike, as one
// run per row read out of color memory through the field's dominoColorStorage.
// Color memory is keyed by the field's cell ids. These tests go through the
// registry only, never the field's private helpers: the registry is the
// contract every saving route uses.

/** A field of 3 rows of 4 dominoes whose rows are -1..1 and dominoes 2..5. */
function fieldWithNegativeRows(): FieldElementDDObject {
  return {
    ...(createDDObject("fieldElement", "DDO-2") as FieldElementDDObject),
    rows: 3,
    dominoesPerRow: 4,
    // One row added below the anchor, and two dominoes cut off on the left.
    originRow: 1,
    originDomino: -2,
  };
}

/** One run as readColorRuns hands it over, copied, since the arrays are reused. */
interface CopiedRun {
  dimensionsIndex: number[];
  colors: number[];
}

/** Every run of `field` read out of `colorByCell`. */
function readRuns(field: FieldElementDDObject, colorByCell: DominoColorsByCell): CopiedRun[] {
  const runs: CopiedRun[] = [];
  getDominoColorStorage(field)!.readColorRuns(colorByCell, (dimensionsIndex, colors, count) => {
    runs.push({ dimensionsIndex: Array.from(dimensionsIndex), colors: Array.from(colors.subarray(0, count)) });
  });
  return runs;
}

/** A color map holding `runs`, written through the field's own storage. */
function writeRuns(field: FieldElementDDObject, runs: CopiedRun[]): DominoColorsByCell {
  const storage = getDominoColorStorage(field)!;
  const colorByCell: DominoColorsByCell = new Map();
  for (const run of runs) storage.writeColorRun(colorByCell, run.dimensionsIndex, run.colors, run.colors.length);
  return colorByCell;
}

/** The field resized to `bounds` the way a handle drag does it. */
function resized(field: FieldElementDDObject, bounds: { x: number; y: number; width: number; height: number }) {
  const patch = applyDDObjectBounds(field, bounds);
  if (!patch) throw new Error("The resize left no dominoes.");
  return { ...field, ...patch } as FieldElementDDObject;
}

/**
 * Where a domino's centre sits on the build plane, in mm — the same sum the
 * field's modeller places it with — as text, so two positions can be compared
 * as map keys despite floating-point noise.
 */
function centreKey(field: FieldElementDDObject, flatIndex: number): string {
  const { row, col } = getDominoRowCol(field)!(flatIndex);
  const size = fieldDominoSize(field);
  const base = gridBaseLocal(field);
  const x = field.position.x + base.x + col * pitchX(size, field.dominoSpacing);
  const y = field.position.y + base.y + row * pitchY(size, field.rowSpacing);
  return `${x.toFixed(3)},${y.toFixed(3)}`;
}

const dominoCount = (field: FieldElementDDObject) => field.rows * field.dominoesPerRow;

describe("a field's color runs", () => {
  it("are its rows from the bottom up, each starting at its first current domino", () => {
    const field = fieldWithNegativeRows();
    const runs = readRuns(field, new Map());
    expect(runs.map((run) => run.dimensionsIndex)).toEqual([
      [-1, 2],
      [0, 2],
      [1, 2],
    ]);
    // Nothing painted reads as unassigned, one color per domino.
    expect(runs.every((run) => run.colors.length === 4 && run.colors.every((color) => color === 0))).toBe(true);
  });

  it("read back exactly as written, on both sides of the anchor, hidden dominoes included", () => {
    const field = fieldWithNegativeRows();
    const written: CopiedRun[] = [
      { dimensionsIndex: [-1, 2], colors: [1, 0, 2, 3] },
      { dimensionsIndex: [0, 2], colors: [0, 0, 0, 0] },
      { dimensionsIndex: [1, 2], colors: [4, HIDDEN_COLOR_FLAG + 3, HIDDEN_COLOR_FLAG, 5] },
    ];
    expect(readRuns(field, writeRuns(field, written))).toEqual(written);
  });

  it("keep no entry for an unassigned domino, and a 0 written over a color deletes it", () => {
    const field = fieldWithNegativeRows();
    const colorByCell = writeRuns(field, [{ dimensionsIndex: [0, 2], colors: [7, 0, 7, 0] }]);
    expect(colorByCell.size).toBe(2);

    getDominoColorStorage(field)!.writeColorRun(colorByCell, [0, 2], [0], 1);
    expect(colorByCell.size).toBe(1);
    expect(readRuns(field, colorByCell)[1].colors).toEqual([0, 0, 7, 0]);
  });

  it("leave out the dominoes a shrink cut off, while the map still remembers them", () => {
    const field = createDDObject("fieldElement", "DDO-2") as FieldElementDDObject;
    // Every domino of the top row painted.
    const topRow = field.rows - 1;
    const colorByCell = writeRuns(field, [
      { dimensionsIndex: [topRow, 0], colors: new Array(field.dominoesPerRow).fill(9) },
    ]);

    const bounds = getDDObjectBounds(field)!;
    const size = fieldDominoSize(field);
    const shorter = resized(field, { ...bounds, height: bounds.height - 1.5 * pitchY(size, field.rowSpacing) });
    expect(shorter.rows).toBeLessThan(field.rows);

    const runs = readRuns(shorter, colorByCell);
    expect(runs).toHaveLength(shorter.rows);
    expect(runs.every((run) => run.colors.every((color) => color === 0))).toBe(true);
    // Still in the map, ready for the row to grow back.
    expect(colorByCell.size).toBe(field.dominoesPerRow);
  });
});

describe("a field's cell ids", () => {
  const field = createDDObject("fieldElement", "DDO-2") as FieldElementDDObject;
  const bounds = getDDObjectBounds(field)!;
  const size = fieldDominoSize(field);
  const px = pitchX(size, field.dominoSpacing);
  const py = pitchY(size, field.rowSpacing);

  // Each resize moves one edge, by enough to add or remove dominoes.
  const resizes = [
    { edge: "left, growing", bounds: { ...bounds, x: bounds.x - 2.5 * px, width: bounds.width + 2.5 * px } },
    { edge: "left, shrinking", bounds: { ...bounds, x: bounds.x + 1.5 * px, width: bounds.width - 1.5 * px } },
    { edge: "right, growing", bounds: { ...bounds, width: bounds.width + 2.5 * px } },
    { edge: "right, shrinking", bounds: { ...bounds, width: bounds.width - 1.5 * px } },
    { edge: "bottom, growing", bounds: { ...bounds, y: bounds.y - 2.5 * py, height: bounds.height + 2.5 * py } },
    { edge: "bottom, shrinking", bounds: { ...bounds, y: bounds.y + 1.5 * py, height: bounds.height - 1.5 * py } },
    { edge: "top, growing", bounds: { ...bounds, height: bounds.height + 2.5 * py } },
    { edge: "top, shrinking", bounds: { ...bounds, height: bounds.height - 1.5 * py } },
  ];

  for (const resize of resizes) {
    it(`name the same domino after a resize from the ${resize.edge} edge`, () => {
      const after = resized(field, resize.bounds);
      expect(dominoCount(after)).not.toBe(dominoCount(field));

      // Give every domino before the resize its own color, keyed by cell id,
      // and note where each one stands.
      const cellIdBefore = getDominoCellId(field)!;
      const colorByCell: DominoColorsByCell = new Map();
      const colorAtCentre = new Map<string, number>();
      for (let i = 0; i < dominoCount(field); i++) {
        colorByCell.set(cellIdBefore(i), i + 1);
        colorAtCentre.set(centreKey(field, i), i + 1);
      }

      // After it, a domino standing where one stood before has that one's
      // color, and a new domino has none.
      const cellIdAfter = getDominoCellId(after)!;
      let keptCount = 0;
      for (let j = 0; j < dominoCount(after); j++) {
        const color = colorByCell.get(cellIdAfter(j));
        expect(color).toBe(colorAtCentre.get(centreKey(after, j)));
        if (color !== undefined) keptCount++;
      }
      // Every domino in both fields kept its color: the smaller field's count.
      expect(keptCount).toBe(Math.min(dominoCount(field), dominoCount(after)));
    });
  }
});
