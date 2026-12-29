import { useMemo } from "react";

import {
  CheckboxField,
  NumberField,
  NumberPairField,
  OptionalNumberField,
  SectionHeader,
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
import { paginateLayout, type PaginatedLayout } from "./paginate";
import {
  LAYOUT_PAGES_MODES,
  MARKING_UNITS,
  PAGE_BREAK_RULES,
  PAGINATION_MODES,
  type LayoutPagesMode,
  type LayoutPlanOptions,
  type MarkingUnits,
  type PageBreakRule,
  type PaginationMode,
} from "./object-model";

/**
 * The Layout plan's options.
 *
 * The summary at the bottom is the part worth keeping: it re-paginates on every
 * change and reports the cell size, the page count and the dominoes per page the
 * settings will actually produce. All are pure functions of the plan and the
 * options, so showing them costs a memo — and under "Paginate Automatically" the
 * per-page figures are worked out rather than typed, so this is the only place
 * they appear at all.
 */
export default function LayoutPlanEditor({
  model,
  options,
  update,
}: BuildPlanOptionsProps<LayoutPlanOptions>) {
  const plan = useMemo(() => paginateLayout(model, options), [model, options]);
  const { capacity } = plan;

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

      <Separator />

      {/* An element that isn't a grid has no rows and columns to divide. It
          prints whole on one page, or, if it declares batch pages, one page
          per batch. */}
      {model.nonGrid ? (
        <>
          {model.nonGrid.batchPages ? (
            <BatchPagesOptions
              optionLabel={model.nonGrid.batchPages.optionLabel}
              options={options}
              update={update}
            />
          ) : (
            <div className={styles.hint}>
              This element prints whole on one page, scaled to fit the paper, with thin lines
              marking where its batches start.
            </div>
          )}
          <Separator />
          <div className={styles.summary}>
            <div>
              <strong>{plan.pages.length + 1}</strong> pages — one legend page plus{" "}
              {plan.pages.length} of layout
            </div>
            <div>
              Each domino prints <strong>{capacity.cellWidthMm.toFixed(1)}</strong> &times;{" "}
              <strong>{capacity.cellHeightMm.toFixed(1)}</strong> mm
            </div>
            <div>
              {model.rows} {model.rowNamePlural.toLowerCase()}, {model.totalDominoes} dominoes
            </div>
          </div>
          {capacity.legibilityWarning && (
            <div className={styles.warning}>{capacity.legibilityWarning}</div>
          )}
        </>
      ) : (
        <GridLayoutOptions model={model} options={options} update={update} plan={plan} />
      )}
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

/**
 * Whether an element that declares batch pages (a circle field's quarters)
 * prints on one page or one page per batch. "Pages by batch" is shown by the
 * element's own name for it ("Four quarter pages").
 */
function BatchPagesOptions({
  optionLabel,
  options,
  update,
}: {
  /** The element's name for its batch pages. */
  optionLabel: string;
  options: LayoutPlanOptions;
  update: (patch: Partial<LayoutPlanOptions>) => void;
}) {
  return (
    <>
      <SelectField
        label="Pages"
        value={options.layoutPages}
        options={LAYOUT_PAGES_MODES}
        labelOf={(mode) => (mode === "Pages by batch" ? optionLabel : mode)}
        onChange={(layoutPages) => update({ layoutPages: layoutPages as LayoutPagesMode })}
      />
      <div className={styles.hint}>
        Automatic prints on one page while the numbers can still be read there. Thin lines
        mark where batches start.
      </div>
      {/* Only the batch pages have straight edges to number along. */}
      <CheckboxField
        label="Row and column numbers"
        value={options.numberRowsAndColumns}
        onChange={(numberRowsAndColumns) => update({ numberRowsAndColumns })}
      />
    </>
  );
}

/** The settings and summary for an element laid out in rows and columns. */
function GridLayoutOptions({
  model,
  options,
  update,
  plan,
}: BuildPlanOptionsProps<LayoutPlanOptions> & { plan: PaginatedLayout }) {
  const { capacity } = plan;
  const { sections } = model;
  return (
    <>
      <SectionHeader>Plan Dividers</SectionHeader>

      {/* An element built in sections (a fall wall) is divided at its joins,
          so there are no division counts to set. Only where pages may end is
          left to choose. */}
      {sections ? (
        <div className={styles.hint}>
          The thick lines fall at the joins between {sections.namePlural}. Unless a break is set
          to Any, pages end only at a join.
        </div>
      ) : (
        <NumberPairField
          label="Major/minor rows"
          first={options.majorRows}
          second={options.minorRows}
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
        value={options.rowBreak}
        options={PAGE_BREAK_RULES}
        onChange={(rowBreak) => update({ rowBreak: rowBreak as PageBreakRule })}
      />
      {/* Staggered columns (a heck wall's) have no divisions: a column rule
          would cut through every other row. */}
      {model.staggeredColumns ? (
        <div className={styles.hint}>
          The rows are staggered, so only rows are divided, and pages may end after any domino.
        </div>
      ) : (
        <>
          {!sections && (
            <NumberPairField
              label="Major/minor columns"
              first={options.majorCols}
              second={options.minorCols}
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
            value={options.colBreak}
            options={PAGE_BREAK_RULES}
            onChange={(colBreak) => update({ colBreak: colBreak as PageBreakRule })}
          />
        </>
      )}

      <CheckboxField
        label="Row and column numbers"
        value={options.numberRowsAndColumns}
        onChange={(numberRowsAndColumns) => update({ numberRowsAndColumns })}
      />

      <Separator />

      <SectionHeader>Pagination</SectionHeader>
      <SelectField
        label="Pagination"
        value={options.pagination}
        options={PAGINATION_MODES}
        onChange={(mode) => update({ pagination: mode as PaginationMode })}
      />
      {/* Each mode reads one pair of fields and ignores the other, so only the
          pair in use is shown. Automatic reads neither — what it worked out
          appears in the summary below. */}
      {options.pagination === "Paginate Manually" && (
        <>
          <NumberField
            label="Rows per page"
            value={options.rowsPerPage}
            min={1}
            unit="rows"
            onChange={(rowsPerPage) => update({ rowsPerPage })}
          />
          <NumberField
            label="Dominoes per page"
            value={options.colsPerPage}
            min={1}
            unit="dom"
            onChange={(colsPerPage) => update({ colsPerPage })}
          />
        </>
      )}
      {options.pagination === "Fit to Pages" && (
        <>
          <OptionalNumberField
            label="Pages wide"
            value={options.pagesWide}
            min={1}
            unit="pg"
            placeholder="auto"
            onChange={(pagesWide) => update({ pagesWide })}
          />
          <OptionalNumberField
            label="Pages long"
            value={options.pagesLong}
            min={1}
            unit="pg"
            placeholder="auto"
            onChange={(pagesLong) => update({ pagesLong })}
          />
          {/* An axis left blank takes the count Automatic would have chosen for
              it — the fewest pages it needs at a readable size. What that came
              out as is in the summary below. */}
          <div className={styles.hint}>
            Blank values will be automatically sized to fit
          </div>
        </>
      )}

      <Separator />

      <div className={styles.summary}>
        <div>
          <strong>{plan.pages.length + 1}</strong> pages — one legend page plus{" "}
          {plan.pages.length} of grid
        </div>
        <div>
          <strong>{capacity.rowsPerPage}</strong> rows &times;{" "}
          <strong>{capacity.colsPerPage}</strong> dominoes per page
        </div>
        <div>
          Each domino prints <strong>{capacity.cellWidthMm.toFixed(1)}</strong> &times;{" "}
          <strong>{capacity.cellHeightMm.toFixed(1)}</strong> mm
        </div>
        <div>
          {model.rows} rows &times; {model.cols} columns, {model.totalDominoes} dominoes
        </div>
      </div>
      {capacity.legibilityWarning && (
        <div className={styles.warning}>{capacity.legibilityWarning}</div>
      )}
    </>
  );
}