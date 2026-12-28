import { useMemo } from "react";

import {
  CheckboxField,
  NumberField,
  ReadOnlyField,
  SelectField,
  Separator,
} from "../../../components/PropertyFields";
import type { BuildPlanOptionsProps } from "../base";
import {
  PAGE_ORIENTATION_OPTIONS,
  PAPER_SIZE_OPTIONS,
  type PageOrientation,
  type PaperSizeId,
} from "../paper";
import styles from "../planOptions.module.css";
import { encodeSortRows } from "./encode";
import type { SortPlanOptions } from "./object-model";

/** The text with its first letter made a capital, for a phrase shown on its own. */
const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The Sort Plan's options.
 *
 * Fewer than the layout's, because paper barely constrains this document — the
 * pages are measured in the browser rather than worked out here, so there is no
 * capacity to choose and nothing to warn about.
 */
export default function SortPlanEditor({
  model,
  options,
  update,
}: BuildPlanOptionsProps<SortPlanOptions>) {
  const rows = useMemo(() => encodeSortRows(model, options), [model, options]);

  const runCount = useMemo(
    () =>
      rows.reduce(
        (total, row) =>
          total + row.batches.reduce((sum, batch) => sum + batch.length, 0),
        0,
      ),
    [rows],
  );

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

      <Separator />

      <CheckboxField
        label="Batching"
        value={options.batching}
        onChange={(batching) => update({ batching })}
      />
      {/* An element that isn't a grid batches its rows by its own rule (a
          circle field's quarters), and one built in sections at its joins (a
          fall wall's walls), so there is no batch size to set. */}
      {model.nonGrid ? (
        <ReadOnlyField label="Batches" value={sentenceCase(model.nonGrid.batchRule)} />
      ) : model.sections ? (
        <ReadOnlyField label="Batches" value={`One per ${model.sections.name}`} />
      ) : (
        <NumberField
          label="Dominoes per batch"
          value={options.batchSize}
          min={1}
          unit="dom"
          disabled={!options.batching}
          onChange={(batchSize) => update({ batchSize })}
        />
      )}

      <div className={styles.summary}>
        <div>
          <strong>{rows.length}</strong> {model.rowNamePlural.toLowerCase()},{" "}
          <strong>{runCount}</strong> runs to count out
        </div>
        <div>
          {model.totalDominoes} dominoes
          {model.skipCount > 0 ? ` and ${model.skipCount} gaps` : ""}
        </div>
        <div>Pages are worked out when the plan opens, from how much text fits.</div>
      </div>
    </>
  );
}