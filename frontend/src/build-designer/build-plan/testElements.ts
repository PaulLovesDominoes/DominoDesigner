import { createDDObject, getDominoRowCol } from "../object-types/registry";
import {
  fieldDominoSize,
  gridBaseLocal,
  pitchX,
  pitchY,
  type FieldElementDDObject,
} from "../object-types/fieldElement/object-model";
import { generateDominoes } from "../dominoes/object-model";
import { useDominoDataStore } from "../dominoes/store";
import type { CommonLayoutOptions } from "./layout/elementLayout";
import { layoutPlanDefinition, type LayoutPlanOptions } from "./layout/object-model";
import type { PlanModel } from "./model";

// For tests only: a field with its dominoes laid out in the domino store, the
// way its modeller would, so a plan can be read back; and the Layout's options
// to print any element with. Each other type's plan tests make their own
// element, in that type's folder.

/** A field of `rows` rows of `dominoesPerRow`, with its anchor at its first domino. */
export function smallField(rows: number, dominoesPerRow: number): FieldElementDDObject {
  return {
    ...(createDDObject("fieldElement", "DDO-2") as FieldElementDDObject),
    rows,
    dominoesPerRow,
    originRow: 0,
    originDomino: 0,
  };
}

/** Puts the field's dominoes in the store where its modeller would, all unturned. */
export function layOutDominoes(field: FieldElementDDObject) {
  const count = field.rows * field.dominoesPerRow;
  const data = generateDominoes(count);
  const size = fieldDominoSize(field);
  const base = gridBaseLocal(field);
  const rowColOf = getDominoRowCol(field)!;
  // Each domino goes at the grid's first center plus whole pitches, the same
  // sum the field's modeller uses.
  for (let i = 0; i < count; i++) {
    const { row, col } = rowColOf(i);
    data.positions[3 * i] = base.x + col * pitchX(size, field.dominoSpacing);
    data.positions[3 * i + 1] = base.y + row * pitchY(size, field.rowSpacing);
  }
  useDominoDataStore.getState().put(field.id, data);
  return data;
}

/** The Layout's default options, which are also the options every layout shares. */
export const LAYOUT_DEFAULTS = layoutPlanDefinition.defaultOptions;

/**
 * The Layout's options for this element, with its layout's own settings and
 * the shared options changed as given.
 */
export function layoutOptions(
  model: PlanModel,
  settings: object,
  common: Partial<CommonLayoutOptions> = {},
): LayoutPlanOptions {
  return { ...LAYOUT_DEFAULTS, ...common, layoutSettings: { [model.layout.id]: settings } };
}
