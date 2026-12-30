import { useMemo } from "react";

import { SelectField, Separator } from "../../../components/PropertyFields";
import type {
  ElementLayout,
  LayoutSettingsProps,
  PlanCoordinates,
} from "../../build-plan/layout/elementLayout";
import styles from "../../build-plan/planOptions.module.css";
import type { LineSegment } from "../base";
import {
  CIRCLE_FIELD_LAYOUT_PAGES,
  DEFAULT_CIRCLE_FIELD_LAYOUT_SETTINGS,
  layOutCircleField,
  paginateCircleField,
  type CircleFieldLayoutSettings,
} from "./printLayoutPages";

/**
 * A circle field's Layout, as its type declares it (`layoutPlan`), given its
 * axes in the domino positions' terms. Only `layOut` changes from one field to
 * the next; the rest is the same every time, so the settings panel is too.
 */
export function circleFieldPrintLayout(
  axes: readonly LineSegment[],
  coordinates: PlanCoordinates,
): ElementLayout<CircleFieldLayoutSettings> {
  // The axes in plan terms, through the same flips as the dominoes.
  const guideLines = axes.map((axis) => {
    const from = coordinates.toPlanPoint(axis.from);
    const to = coordinates.toPlanPoint(axis.to);
    return { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
  });
  return {
    id: "circleField",
    defaultSettings: DEFAULT_CIRCLE_FIELD_LAYOUT_SETTINGS,
    Settings: CircleFieldLayoutSettingsPanel,
    layOut: (model, common, settings) => layOutCircleField(model, common, settings, guideLines),
  };
}

/** A circle field's Layout settings, and the summary of what they produce. */
function CircleFieldLayoutSettingsPanel({
  model,
  common,
  settings,
  update,
}: LayoutSettingsProps<CircleFieldLayoutSettings>) {
  const pagination = useMemo(() => paginateCircleField(model, common, settings), [model, common, settings]);
  const { capacity } = pagination;
  const pageCount = pagination.pages.length;

  return (
    <>
      <SelectField
        label="Pages"
        value={settings.pages}
        options={CIRCLE_FIELD_LAYOUT_PAGES}
        onChange={(pages) => update({ pages })}
      />
      <div className={styles.hint}>
        Automatic prints on one page while the numbers can still be read there. Thin lines mark
        where batches start.
      </div>
      <Separator />
      <div className={styles.summary}>
        <div>
          <strong>{pageCount + 1}</strong> pages — one legend page plus {pageCount} of layout
        </div>
        <div>
          Each domino prints <strong>{capacity.cellWidthMm.toFixed(1)}</strong> &times;{" "}
          <strong>{capacity.cellHeightMm.toFixed(1)}</strong> mm
        </div>
        <div>
          {model.rows} {model.rowNamePlural.toLowerCase()}, {model.totalDominoes} dominoes
        </div>
      </div>
      {capacity.legibilityWarning && <div className={styles.warning}>{capacity.legibilityWarning}</div>}
    </>
  );
}
