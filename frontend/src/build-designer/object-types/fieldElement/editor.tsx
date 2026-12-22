import { useMemo } from "react";

import {
  NumberField,
  ReadOnlyField,
  SelectField,
} from "../../../components/PropertyFields";
import { useStore } from "../../../store";
import type { SpacingPreset } from "../../../form-factors/base";
import {
  FORM_FACTOR_IDS,
  getFormFactor,
  getFormFactorLabel,
} from "../../../form-factors/registry";
import { inventoryFormFactors } from "../../../domino-inventory/object-model";
import type { DDObjectEditorProps } from "../base";
import { rectangleOfDrag } from "../creationDrag";
import {
  normalizeField,
  refitFieldFormFactor,
  type FieldElementDDObject,
} from "./object-model";

/**
 * What the (?) beside Domino Size explains. The inventory calls the same thing
 * "Size", so this names that column to say where to go.
 */
const FORM_FACTOR_EXPLANATION =
  "Only domino sizes which are in your inventory are available to be selected. To build with another " +
  "domino size, add some dominoes in that size to your inventory (its Size column).\n\n" +
  "Once created, the domino size is fixed for the field " +
  "(at least for now).";

const CUSTOM = "Custom";

// dominoSpacing is a float; compare with a tolerance rather than for equality.
const SPACING_EPS = 1e-6;

/** The template matching a spacing, or "Custom" when none does. */
const presetFor = (presets: readonly SpacingPreset[], spacing: number) =>
  presets.find((p) => Math.abs(p.value - spacing) < SPACING_EPS)?.name ?? CUSTOM;

/**
 * Property controls for a domino field. Reached only through
 * fieldElementDefinition.editor. Every control previews live on the canvas.
 *
 * A field is described by its form factor (which kind of domino it is made of),
 * its domino counts and its domino spacing. Labeled as "Domino Size".
 *
 * Unlike most editors this one reads the app store directly, for three things
 * its `ddObject` cannot tell it: whether the dialog is creating the field (the
 * only time its form factor can be chosen), the rectangle that was drawn, and
 * which form factors the inventory has colors in. The store reaches this module
 * through the type registry, so the two import each other — harmless, because
 * the store is only read while rendering, never as the modules load.
 */
export default function FieldElementEditor({
  ddObject,
  update,
}: DDObjectEditorProps<FieldElementDDObject>) {
  const creating = useStore((s) => s.creatingDDObjectId === ddObject.id);
  const creationDrag = useStore((s) => s.creationDrag);
  const inventoryEntries = useStore((s) => s.inventoryEntries);
  const setNewElementFormFactor = useStore((s) => s.setNewElementFormFactor);

  // Memoized: a selector returning this fresh Set would re-render forever.
  const formFactorsWithColors = useMemo(
    () => new Set(inventoryFormFactors(inventoryEntries)),
    [inventoryEntries],
  );

  // The Template dropdown's choices belong to the form factor: a gap that suits
  // a pro domino is wrong for a mini. They are UI presets, not layout geometry —
  // they map a friendly name onto a `dominoSpacing` value and nothing more.
  const { spacingPresets } = getFormFactor(ddObject.formFactor);
  const presetOptions = useMemo(
    () => [...spacingPresets.map((p) => p.name), CUSTOM],
    [spacingPresets],
  );

  // Every edit goes through normalizeField, so the store never holds a field
  // whose size and counts disagree.
  const set = (patch: Partial<FieldElementDDObject>) =>
    update(normalizeField({ ...ddObject, ...patch }));

  return (
    <>
      {/* Chosen only while creating. An existing field's colors belong to its
          form factor's inventory entries, so changing it afterwards would leave
          them meaning nothing — an edit shows the form factor as plain text. */}
      {creating ? (
        <SelectField
          label="Domino Size"
          value={ddObject.formFactor}
          options={FORM_FACTOR_IDS}
          labelOf={getFormFactorLabel}
          // The field's own form factor stays choosable even if the inventory
          // has since lost its colors, or the dropdown would show a blank.
          isOptionDisabled={(id) =>
            id !== ddObject.formFactor && !formFactorsWithColors.has(id)
          }
          explanation={FORM_FACTOR_EXPLANATION}
          onChange={(formFactor) => {
            // Remembered, so the next field drawn starts with the same one.
            setNewElementFormFactor(formFactor);
            update(
              creationDrag
                ? refitFieldFormFactor(ddObject, formFactor, rectangleOfDrag(creationDrag))
                : normalizeField({ ...ddObject, formFactor }),
            );
          }}
        />
      ) : (
        <ReadOnlyField label="Domino Size" value={getFormFactorLabel(ddObject.formFactor)} />
      )}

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

      {/* Both spacings are the clear gap between neighbours, not center-to-
          center pitch — the domino's own footprint is added on top. */}
      <NumberField
        label="Row spacing"
        value={ddObject.rowSpacing}
        unit="mm"
        float
        onChange={(rowSpacing) => set({ rowSpacing })}
      />
      {/* Selecting a template writes its spacing; the selection is derived from
          the current spacing, so typing a value below flips this to match (or to
          "Custom"). Choosing "Custom" is a no-op — it only ever displays. A form
          factor with no templates gets no dropdown, since "Custom" alone would
          offer nothing to choose. */}
      {spacingPresets.length > 0 && (
        <SelectField
          label="Template"
          value={presetFor(spacingPresets, ddObject.dominoSpacing)}
          options={presetOptions}
          onChange={(name) => {
            const preset = spacingPresets.find((p) => p.name === name);
            if (preset) set({ dominoSpacing: preset.value });
          }}
        />
      )}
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
