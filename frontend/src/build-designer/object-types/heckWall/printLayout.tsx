import { useMemo } from "react";

import {
  NumberPairField,
  SectionHeader,
  SelectField,
  Separator,
} from "../../../components/PropertyFields";
import type { ElementLayout, LayoutSettingsProps } from "../../build-plan/layout/elementLayout";
import { PAGE_BREAK_RULES } from "../../build-plan/layout/toolkit/pageBreaks";
import { GridSummary, PaginationFields } from "../../build-plan/layout/toolkit/PagingFields";
import styles from "../../build-plan/planOptions.module.css";
import {
  DEFAULT_HECK_WALL_LAYOUT_SETTINGS,
  layOutHeckWall,
  paginateHeckWall,
  type HeckWallLayoutSettings,
} from "./printLayoutPages";

/**
 * A heck wall's Layout, as its type declares it (`layoutPlan`). Made once, on
 * first use, so its settings panel is the same component every time.
 */
let heckWallLayout: ElementLayout<HeckWallLayoutSettings> | undefined;

export function heckWallPrintLayout(): ElementLayout<HeckWallLayoutSettings> {
  heckWallLayout ??= {
    id: "heckWall",
    defaultSettings: DEFAULT_HECK_WALL_LAYOUT_SETTINGS,
    Settings: HeckWallLayoutSettingsPanel,
    layOut: layOutHeckWall,
  };
  return heckWallLayout;
}

/** A heck wall's Layout settings, and the summary of what they produce. */
function HeckWallLayoutSettingsPanel({
  model,
  common,
  settings,
  update,
}: LayoutSettingsProps<HeckWallLayoutSettings>) {
  const pagination = useMemo(() => paginateHeckWall(model, common, settings), [model, common, settings]);

  return (
    <>
      <SectionHeader>Plan Dividers</SectionHeader>
      <NumberPairField
        label="Major/minor rows"
        first={settings.majorRows}
        second={settings.minorRows}
        firstLabel="Major row division"
        secondLabel="Minor row division"
        min={1}
        unit="rows"
        onChangeFirst={(majorRows) => update({ majorRows })}
        onChangeSecond={(minorRows) => update({ minorRows })}
      />
      <SelectField
        label="Break rows on"
        value={settings.rowBreak}
        options={PAGE_BREAK_RULES}
        onChange={(rowBreak) => update({ rowBreak })}
      />
      {/* A column rule would cut through every other row. */}
      <div className={styles.hint}>
        The rows are staggered, so only rows are divided, and pages may end after any domino.
      </div>

      <Separator />
      <PaginationFields settings={settings} update={update} />
      <GridSummary model={model} pageCount={pagination.pages.length} capacity={pagination.capacity} />
    </>
  );
}
