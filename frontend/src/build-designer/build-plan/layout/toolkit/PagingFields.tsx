import {
  NumberField,
  OptionalNumberField,
  SectionHeader,
  SelectField,
  Separator,
} from "../../../../components/PropertyFields";
import type { PlanModel } from "../../model";
import styles from "../../planOptions.module.css";
import { PAGINATION_MODES, type LayoutCapacity, type PagingSettings } from "./capacity";

/**
 * The parts of a layout's options panel that every layout cut into pages of
 * rows and columns shares: the Pagination section, and the summary of what the
 * settings produce.
 */

/** The Pagination section, for the settings resolveGridCapacity reads. */
export function PaginationFields({
  settings,
  update,
}: {
  settings: PagingSettings;
  update: (patch: Partial<PagingSettings>) => void;
}) {
  return (
    <>
      <SectionHeader>Pagination</SectionHeader>
      <SelectField
        label="Pagination"
        value={settings.pagination}
        options={PAGINATION_MODES}
        onChange={(pagination) => update({ pagination })}
      />
      {/* Each mode reads one pair of fields and ignores the other, so only the
          pair in use is shown. Automatic reads neither — what it worked out
          appears in the summary below. */}
      {settings.pagination === "Paginate Manually" && (
        <>
          <NumberField
            label="Rows per page"
            value={settings.rowsPerPage}
            min={1}
            unit="rows"
            onChange={(rowsPerPage) => update({ rowsPerPage })}
          />
          <NumberField
            label="Dominoes per page"
            value={settings.colsPerPage}
            min={1}
            unit="dom"
            onChange={(colsPerPage) => update({ colsPerPage })}
          />
        </>
      )}
      {settings.pagination === "Fit to Pages" && (
        <>
          <OptionalNumberField
            label="Pages wide"
            value={settings.pagesWide}
            min={1}
            unit="pg"
            placeholder="auto"
            onChange={(pagesWide) => update({ pagesWide })}
          />
          <OptionalNumberField
            label="Pages long"
            value={settings.pagesLong}
            min={1}
            unit="pg"
            placeholder="auto"
            onChange={(pagesLong) => update({ pagesLong })}
          />
          {/* An axis left blank takes the count Automatic would have chosen for
              it — the fewest pages it needs at a readable size. What that came
              out as is in the summary below. */}
          <div className={styles.hint}>Blank values will be automatically sized to fit</div>
        </>
      )}
    </>
  );
}

/**
 * What the settings will produce, worked out live: the page count, how much
 * goes on a page, and how big each domino prints. Under "Paginate
 * Automatically" the per-page figures are worked out rather than typed, so
 * this is the only place they appear at all.
 */
export function GridSummary({
  model,
  pageCount,
  capacity,
}: {
  model: PlanModel;
  pageCount: number;
  capacity: LayoutCapacity;
}) {
  return (
    <>
      <Separator />
      <div className={styles.summary}>
        <div>
          <strong>{pageCount + 1}</strong> pages — one legend page plus {pageCount} of grid
        </div>
        <div>
          <strong>{capacity.rowsPerPage}</strong> rows &times; <strong>{capacity.colsPerPage}</strong>{" "}
          dominoes per page
        </div>
        <div>
          Each domino prints <strong>{capacity.cellWidthMm.toFixed(1)}</strong> &times;{" "}
          <strong>{capacity.cellHeightMm.toFixed(1)}</strong> mm
        </div>
        <div>
          {model.rows} rows &times; {model.cols} columns, {model.totalDominoes} dominoes
        </div>
      </div>
      {capacity.legibilityWarning && <div className={styles.warning}>{capacity.legibilityWarning}</div>}
    </>
  );
}
