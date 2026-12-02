import {
  NumberField,
  ReadOnlyField,
  SelectField,
} from "../../../components/PropertyFields";
import type { DDObjectEditorProps } from "../base";
import { 
  normalizeField,
  type FieldElementDDObject } from "./object-model";

/**
 * Standard domino spacings (mm of clear gap), offered as a pull-down over the
 * raw "Domino spacing" number below. These are UI presets, not layout geometry —
 * they map a friendly name onto a `dominoSpacing` value and nothing more, so
 * they live with the editor rather than the object model.
 */
const SPACING_PRESETS = [
  { name: "Lego", value: 8 },
  { name: "H5", value: 8.5 },
  { name: "H5-Disney", value: 12.5 },
  { name: "Bulk", value: 12.75 },
] as const;

const CUSTOM = "Custom";

const PRESET_OPTIONS = [...SPACING_PRESETS.map((p) => p.name), CUSTOM];
// dominoSpacing is a float; compare with a tolerance rather than for equality.

const SPACING_EPS = 1e-6;

/** The preset matching a spacing, or "Custom" when none does. */
const presetFor = (spacing: number) =>
  SPACING_PRESETS.find((p) => Math.abs(p.value - spacing) < SPACING_EPS)?.name ??
  CUSTOM;

/**
 * Property controls for a domino field. Reached only through
 * fieldElementDefinition.editor. Every control previews live on the canvas.
 *
 * A field is described by domino counts and domino spacing.
 */
export default function FieldElementEditor({
  ddObject,
  update,
}: DDObjectEditorProps<FieldElementDDObject>) {
  // Every edit goes through normalizeField, so the store never holds a field
  // whose size and counts disagree.
  const set = (patch: Partial<FieldElementDDObject>) =>
    update(normalizeField({ ...ddObject, ...patch }));

  return (
    <>
      <NumberField
        label="Rows"
        value={ddObject.rows}
        min={1}
        step={1}
        onChange={(rows) => set({ rows })}
      />
      <NumberField
        label="Dominoes/row"
        value={ddObject.dominoesPerRow}
        min={1}
        step={1}
        onChange={(dominoesPerRow) => set({ dominoesPerRow })}
      />
      {/* Exactly rows x dominoes/row, not an estimate: a field's grid is fully
          rectangular, so every position holds a domino. Derived from the two
          counts rather than read from the domino store, whose count only catches
          up once the modeller has regenerated. */}
      <ReadOnlyField
        label="Total dominoes"
        value={(ddObject.rows * ddObject.dominoesPerRow).toLocaleString()}
      />

      {/* Both spacings are the clear gap between neighbours, not centre-to-
          centre pitch — the domino's own footprint is added on top. */}
      <NumberField
        label="Row spacing"
        value={ddObject.rowSpacing}
        unit="mm"
        float
        onChange={(rowSpacing) => set({ rowSpacing })}
      />
      {/* Selecting a preset writes its spacing; the selection is derived from
          the current spacing, so typing a value below flips this to match (or to
          "Custom"). Choosing "Custom" is a no-op — it only ever displays. */}
      <SelectField
        label="Template"
        value={presetFor(ddObject.dominoSpacing)}
        options={PRESET_OPTIONS}
        onChange={(name) => {
          const preset = SPACING_PRESETS.find((p) => p.name === name);
          if (preset) set({ dominoSpacing: preset.value });
        }}
      />
      <NumberField
        label="Domino spacing"
        value={ddObject.dominoSpacing}
        unit="mm"
        float
        onChange={(dominoSpacing) => set({ dominoSpacing })}
      />


    </>
  );
}
