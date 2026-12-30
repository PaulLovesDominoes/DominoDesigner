import { useMemo } from "react";

import {
  NumberField,
  NumberPairField,
  SectionHeader,
  SelectField,
  Separator,
} from "../../../../components/PropertyFields";
import styles from "../../planOptions.module.css";
import type { ElementLayout, LayoutSettingsProps } from "../elementLayout";
import { PAGE_BREAK_RULES } from "../toolkit/pageBreaks";
import { GridSummary, PaginationFields } from "../toolkit/PagingFields";
import {
  DEFAULT_GRID_AT_JOINS_SETTINGS,
  DEFAULT_GRID_LAYOUT_SETTINGS,
  layOutGrid,
  paginateGrid,
  type GridDivisions,
  type GridLayoutSettings,
} from "./paginateGrid";

/**
 * The grid Layout as an element declares it: `gridLayout("settings")` for a
 * field, divided every so many rows and columns, or `gridLayout("joins")` for
 * an element built in sections (a fall wall), divided at its joins. Each
 * remembers its settings apart, since the joins version has no thick rules to
 * set.
 */
export function gridLayout(divideAt: GridDivisions): ElementLayout<GridLayoutSettings> {
  // Made once each, on first use, so the settings panel is the same component
  // every time it is asked for.
  let layout = gridLayouts.get(divideAt);
  if (!layout) {
    layout = {
      id: divideAt === "joins" ? "gridAtJoins" : "grid",
      defaultSettings: divideAt === "joins" ? DEFAULT_GRID_AT_JOINS_SETTINGS : DEFAULT_GRID_LAYOUT_SETTINGS,
      Settings: divideAt === "joins" ? JoinsGridSettings : FieldGridSettings,
      layOut: (model, common, settings) => layOutGrid(model, common, settings, divideAt),
    };
    gridLayouts.set(divideAt, layout);
  }
  return layout;
}

const gridLayouts = new Map<GridDivisions, ElementLayout<GridLayoutSettings>>();

function FieldGridSettings(props: LayoutSettingsProps<GridLayoutSettings>) {
  return <GridSettings {...props} divideAt="settings" />;
}

function JoinsGridSettings(props: LayoutSettingsProps<GridLayoutSettings>) {
  return <GridSettings {...props} divideAt="joins" />;
}

/** The grid's settings and the summary of what they produce. */
function GridSettings({
  model,
  common,
  settings,
  update,
  divideAt,
}: LayoutSettingsProps<GridLayoutSettings> & { divideAt: GridDivisions }) {
  const pagination = useMemo(
    () => paginateGrid(model, common, settings, divideAt),
    [model, common, settings, divideAt],
  );
  const joins = divideAt === "joins" ? model.sections : undefined;

  return (
    <>
      <SectionHeader>Plan Dividers</SectionHeader>

      {/* An element built in sections has its thick lines at its joins, so only
          the thin lines between them have a count to set. */}
      {joins ? (
        <>
          <div className={styles.hint}>
            The thick lines fall at the joins between {joins.namePlural}, and the thin lines every
            so many rows and dominoes after each join.
          </div>
          <NumberField
            label="Minor rows"
            value={settings.minorRows}
            min={1}
            unit="rows"
            onChange={(minorRows) => update({ minorRows })}
          />
        </>
      ) : (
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
      )}
      <SelectField
        label="Break rows on"
        value={settings.rowBreak}
        options={PAGE_BREAK_RULES}
        onChange={(rowBreak) => update({ rowBreak })}
      />
      {joins ? (
        <NumberField
          label="Minor columns"
          value={settings.minorCols}
          min={1}
          unit="dom"
          onChange={(minorCols) => update({ minorCols })}
        />
      ) : (
        <NumberPairField
          label="Major/minor columns"
          first={settings.majorCols}
          second={settings.minorCols}
          firstLabel="Major column division"
          secondLabel="Minor column division"
          min={1}
          unit="dom"
          onChangeFirst={(majorCols) => update({ majorCols })}
          onChangeSecond={(minorCols) => update({ minorCols })}
        />
      )}
      <SelectField
        label="Break columns on"
        value={settings.colBreak}
        options={PAGE_BREAK_RULES}
        onChange={(colBreak) => update({ colBreak })}
      />

      <Separator />
      <PaginationFields settings={settings} update={update} />
      <GridSummary model={model} pageCount={pagination.pages.length} capacity={pagination.capacity} />
    </>
  );
}
