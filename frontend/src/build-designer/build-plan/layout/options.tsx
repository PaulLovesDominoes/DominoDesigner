import { CheckboxField, SelectField, Separator } from "../../../components/PropertyFields";
import type { BuildPlanOptionsProps } from "../base";
import {
  PAGE_ORIENTATION_OPTIONS,
  PAPER_SIZE_OPTIONS,
  type PageOrientation,
  type PaperSizeId,
} from "../paper";
import styles from "../planOptions.module.css";
import type { MarkingUnits } from "./elementLayout";
import { layoutSettingsFor, MARKING_UNITS, type LayoutPlanOptions } from "./object-model";

/**
 * The Layout plan's options: the settings every layout shares, then the
 * element's own layout's settings and its summary of what they produce
 * (PlanModel.layout's `Settings`).
 */
export default function LayoutPlanEditor({
  model,
  options,
  update,
}: BuildPlanOptionsProps<LayoutPlanOptions>) {
  const { layout } = model;
  const LayoutSettings = layout.Settings;

  return (
    <>
      <SelectField
        label="Orientation"
        value={options.orientation}
        options={PAGE_ORIENTATION_OPTIONS}
        onChange={(o) => update({ orientation: o as PageOrientation })}
      />
      <SelectField
        label="Paper size"
        value={options.paper}
        options={PAPER_SIZE_OPTIONS}
        onChange={(paper) => update({ paper: paper as PaperSizeId })}
      />
      {model.markings && (
        <MarkingsOption title={model.markings.title} options={options} update={update} />
      )}
      <CheckboxField
        label="Row and column numbers"
        value={options.numberRowsAndColumns}
        onChange={(numberRowsAndColumns) => update({ numberRowsAndColumns })}
      />

      <Separator />

      <LayoutSettings
        model={model}
        common={options}
        settings={layoutSettingsFor(layout, options)}
        // A layout's settings are remembered under its id, beside every other
        // layout's.
        update={(patch: object) =>
          update({
            layoutSettings: {
              ...options.layoutSettings,
              [layout.id]: { ...(layoutSettingsFor(layout, options) as object), ...patch },
            },
          })
        }
      />
    </>
  );
}

/**
 * The units the element's distances for marking out are listed in, on the
 * legend page, as one sentence: "Output circle dimensions in [English] units".
 * They are always listed for an element that gives them, so the units are the
 * only choice.
 */
function MarkingsOption({
  title,
  options,
  update,
}: {
  /** What the distances are, from the element ("Circle dimensions"). */
  title: string;
  options: LayoutPlanOptions;
  update: (patch: Partial<LayoutPlanOptions>) => void;
}) {
  return (
    <div className={styles.sentenceOption}>
      Output {title.toLowerCase()} in
      <select
        aria-label={`Units for ${title.toLowerCase()}`}
        value={options.markingUnits}
        onChange={(e) => update({ markingUnits: e.target.value as MarkingUnits })}
      >
        {MARKING_UNITS.map((units) => (
          <option key={units} value={units}>
            {units}
          </option>
        ))}
      </select>
      units
    </div>
  );
}
