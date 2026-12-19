import { beforeEach, describe, expect, it } from "vitest";

import { applyDDObjectBounds, createDDObject, getDDObjectBounds } from "../object-types/registry";
import {
  fieldDominoSize,
  pitchX,
  type FieldElementDDObject,
} from "../object-types/fieldElement/object-model";
import { restoreDominoColors, syncDominoColorMemory, useDominoColorMemoryStore } from "./colorMemory";
import { generateDominoes, withHiddenColorId, type DominoData } from "./object-model";
import { useDominoDataStore } from "./store";

// Color memory is what saving reads, so whatever it holds is what a build is
// stored with. These tests play the part of a field's modeller: every time the
// field changes, it makes fresh dominoes, has restoreDominoColors fill in their
// colors from memory, and puts them in the domino store.

/** What the field's modeller does when the field changes: new dominoes, colors restored. */
function regenerate(field: FieldElementDDObject): DominoData {
  const data = generateDominoes(field.rows * field.dominoesPerRow);
  restoreDominoColors(field, data);
  useDominoDataStore.getState().put(field.id, data);
  return data;
}

/** A user's color change as commitDominoColors makes it: the live dominoes, then memory. */
function paint(field: FieldElementDDObject, data: DominoData, indices: number[], colorId: number) {
  for (const index of indices) data.colorIds[index] = colorId;
  syncDominoColorMemory(field, indices, indices.map(() => colorId));
}

/** The field resized on its left edge by `pitches` pitches (negative shrinks it). */
function widenedOnLeft(field: FieldElementDDObject, pitches: number): FieldElementDDObject {
  const bounds = getDDObjectBounds(field)!;
  const shift = pitches * pitchX(fieldDominoSize(field), field.dominoSpacing);
  const patch = applyDDObjectBounds(field, { ...bounds, x: bounds.x - shift, width: bounds.width + shift });
  return { ...field, ...patch } as FieldElementDDObject;
}

const newField = () => createDDObject("fieldElement", "DDO-2") as FieldElementDDObject;

beforeEach(() => {
  useDominoDataStore.getState().dominoes.clear();
  useDominoColorMemoryStore.getState().entries.clear();
});

describe("restoreDominoColors", () => {
  it("keeps every domino's color through a resize that renumbers them", () => {
    const field = newField();
    const data = regenerate(field);
    // The first domino of the second row.
    const firstOfSecondRow = field.dominoesPerRow;
    paint(field, data, [firstOfSecondRow], 5);

    // Two dominoes added on the left of every row: the painted one is now
    // third in its row, and each row is two longer.
    const wider = widenedOnLeft(field, 2.5);
    expect(wider.dominoesPerRow).toBe(field.dominoesPerRow + 2);
    const widerData = regenerate(wider);
    expect(widerData.colorIds[wider.dominoesPerRow + 2]).toBe(5);
    expect(Array.from(widerData.colorIds).filter((color) => color !== 0)).toEqual([5]);
  });

  it("brings back the colors of dominoes cut off and then grown back", () => {
    const field = newField();
    const data = regenerate(field);
    paint(field, data, [0], 6);

    // Shrinking from the left cuts the painted domino off, and it is gone
    // from the dominoes on screen...
    const narrower = widenedOnLeft(field, -1.5);
    const narrowerData = regenerate(narrower);
    expect(Array.from(narrowerData.colorIds).every((color) => color === 0)).toBe(true);

    // ...but growing back brings it back painted.
    const restored = regenerate(widenedOnLeft(narrower, 1.5));
    expect(restored.colorIds[0]).toBe(6);
  });

  it("picks up a color written straight into the dominoes since the last rebuild", () => {
    // A write that didn't reach memory is taken from the dominoes on the way
    // through a rebuild, which is what lets an older route still be saved.
    const field = newField();
    const data = regenerate(field);
    data.colorIds[3] = 8;
    const rebuilt = regenerate({ ...field });
    expect(rebuilt.colorIds[3]).toBe(8);
  });
});

describe("syncDominoColorMemory", () => {
  it("forgets a domino whose color goes back to unassigned, so a rebuild doesn't repaint it", () => {
    // The bug it guards: paint, undo the paint, then delete the field and undo
    // the delete. The undo rebuilds the field, and a color memory still holding
    // the undone paint would put it back.
    const field = newField();
    const data = regenerate(field);
    paint(field, data, [2], 4);
    paint(field, data, [2], 0);

    expect(useDominoColorMemoryStore.getState().get(field.id)!.colorByCell.size).toBe(0);
    const rebuilt = regenerate({ ...field });
    expect(rebuilt.colorIds[2]).toBe(0);
  });

  it("keeps a hidden domino hidden, with its color underneath, through a rebuild", () => {
    const field = newField();
    const data = regenerate(field);
    paint(field, data, [1], withHiddenColorId(7));

    const rebuilt = regenerate({ ...field });
    expect(rebuilt.colorIds[1]).toBe(withHiddenColorId(7));
  });

  it("records a change for the element's current layout, not the one it was last rebuilt for", () => {
    // Memory's cell ids must name dominoes by place, whatever their number.
    const field = newField();
    regenerate(field);
    const wider = widenedOnLeft(field, 2.5);
    const widerData = regenerate(wider);
    // The third domino of the wider field is the first of the original one.
    paint(wider, widerData, [2], 3);

    const original = regenerate({ ...field });
    expect(original.colorIds[0]).toBe(3);
  });
});
