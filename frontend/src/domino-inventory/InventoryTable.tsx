import { useMemo, type KeyboardEvent } from "react";
import { RiArrowDownSLine, RiArrowUpSLine } from "@remixicon/react";

import { useStore } from "../store";
import type { BuildUsingColor } from "../build-designer/build-model/storage/buildStorage";
import { listInWords } from "../utils/listInWords";
import { ColorCell, NumberCell, ReadOnlyCell, SelectCell, TextCell } from "./TableCells";
import { FORM_FACTOR_IDS, type FormFactorId } from "../form-factors/registry";
import {
  BRAND_OPTIONS,
  FINISH_OPTIONS,
  MATERIAL_OPTIONS,
  MAX_COLOR_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_SHORTCUT_LENGTH,
  brandLabel,
  finishLabel,
  formFactorLabel,
  materialLabel,
  ownedInventoryEntries,
  sortInventoryEntries,
  type InventoryEntry,
  type InventorySortColumn,
} from "./object-model";
import styles from "./InventoryTable.module.css";

/**
 * Sortable header. The Select column is the one header not wired through
 * setInventorySort — a checkbox-based Select column is far more useful as
 * "select all" than as a boolean sort, so its header hosts a select-all
 * checkbox instead (see SelectAllHeader below). Notes has no header control
 * at all: the spec explicitly excludes it from sorting.
 */
function SortableHeader({
  column,
  label,
  sortColumn,
  sortDirection,
  onSort,
}: {
  column: InventorySortColumn;
  label: string;
  sortColumn: InventorySortColumn | null;
  sortDirection: "asc" | "desc";
  onSort: (column: InventorySortColumn) => void;
}) {
  const active = sortColumn === column;
  return (
    <th className={styles.sortableHeader}>
      <button type="button" className={styles.headerButton} onClick={() => onSort(column)}>
        <span>{label}</span>
        {active &&
          (sortDirection === "asc" ? (
            <RiArrowUpSLine size={14} />
          ) : (
            <RiArrowDownSLine size={14} />
          ))}
      </button>
    </th>
  );
}

/**
 * The Size cell. A color's size can't change once a build uses it: every field
 * painted with it is of that size, and an element is colored only from its own
 * size's colors. So a color in use shows its size as plain text, and Duplicate
 * is the way to get the same color in another size.
 */
function SizeCell({
  entry,
  buildsUsingColor,
  onChange,
}: {
  entry: InventoryEntry;
  /** The builds using this color; null while they are still being looked up. */
  buildsUsingColor: readonly BuildUsingColor[] | null;
  onChange: (formFactor: FormFactorId) => void;
}) {
  // Until the lookup has answered, it isn't known whether changing the size is
  // safe, so the dropdown stays switched off — and stays so if the lookup failed.
  if (buildsUsingColor === null) {
    return (
      <SelectCell
        value={entry.formFactor}
        options={FORM_FACTOR_IDS}
        labelOf={formFactorLabel}
        onChange={onChange}
        disabled
        title="Checking which builds use this color…"
      />
    );
  }
  if (buildsUsingColor.length > 0) {
    const buildNames = listInWords(buildsUsingColor.map((build) => build.name));
    return (
      <ReadOnlyCell
        text={formFactorLabel(entry.formFactor)}
        title={
          `Used in ${buildNames}. ` +
          "Duplicate this row if you need to use this color with a different size domino."
        }
      />
    );
  }
  return (
    <SelectCell value={entry.formFactor} options={FORM_FACTOR_IDS} labelOf={formFactorLabel} onChange={onChange} />
  );
}

function InventoryRow({
  entry,
  selected,
  buildsUsingColor,
}: {
  entry: InventoryEntry;
  selected: boolean;
  /** The builds using this color; null while they are still being looked up. */
  buildsUsingColor: readonly BuildUsingColor[] | null;
}) {
  const toggleSelected = useStore((s) => s.toggleInventorySelected);
  const update = useStore((s) => s.updateInventoryEntry);

  const patch = (p: Partial<InventoryEntry>) => update(entry.inventoryNumber, p);

  return (
    <tr className={styles.row}>
      <td>
        <input
          type="checkbox"
          checked={selected}
          onChange={() => toggleSelected(entry.inventoryNumber)}
          aria-label={`Select ${entry.colorName}`}
        />
      </td>
      <td>
        <NumberCell value={entry.available} onChange={(available) => patch({ available })} />
      </td>
      <td>
        <TextCell
          value={entry.colorName}
          maxLength={MAX_COLOR_NAME_LENGTH}
          onChange={(colorName) => patch({ colorName })}
        />
      </td>
      <td>
        <ColorCell value={entry.color} onChange={(color) => patch({ color })} />
      </td>
      <td>
        <SizeCell
          entry={entry}
          buildsUsingColor={buildsUsingColor}
          onChange={(formFactor) => patch({ formFactor })}
        />
      </td>
      <td>
        <SelectCell
          value={entry.material}
          options={MATERIAL_OPTIONS}
          labelOf={materialLabel}
          onChange={(material) => patch({ material })}
        />
      </td>
      <td>
        <SelectCell
          value={entry.finish}
          options={FINISH_OPTIONS}
          labelOf={finishLabel}
          onChange={(finish) => patch({ finish })}
        />
      </td>
      <td>
        <SelectCell
          value={entry.brand}
          options={BRAND_OPTIONS}
          labelOf={brandLabel}
          onChange={(brand) => patch({ brand })}
        />
      </td>
      <td>
        <TextCell
          value={entry.shortcut}
          maxLength={MAX_SHORTCUT_LENGTH}
          onChange={(shortcut) => patch({ shortcut })}
        />
      </td>
      <td className={styles.notesCell} title={entry.notes}>
        <TextCell
          value={entry.notes}
          maxLength={MAX_NOTES_LENGTH}
          truncate
          onChange={(notes) => patch({ notes })}
        />
      </td>
    </tr>
  );
}

/**
 * The My Dominoes tab: every color the user owns. Other Dominoes have a table of their own.
 *
 * `buildsByInventoryNumber` is which stored builds use each color, read by the
 * screen when it opens; null until then, or if it couldn't be read. It can't
 * miss a build's last edits: this screen is reached only from Home, and leaving
 * the Build Designer for Home waits for the build's save to finish
 * (openBuild.ts's leaveBuildDesigner).
 */
export default function InventoryTable({
  buildsByInventoryNumber,
}: {
  buildsByInventoryNumber: ReadonlyMap<number, readonly BuildUsingColor[]> | null;
}) {
  const allEntries = useStore((s) => s.inventoryEntries);
  const entries = useMemo(() => ownedInventoryEntries(allEntries), [allEntries]);
  const sortColumn = useStore((s) => s.inventorySortColumn);
  const sortDirection = useStore((s) => s.inventorySortDirection);
  const setSort = useStore((s) => s.setInventorySort);
  const selectedIds = useStore((s) => s.inventorySelectedIds);
  const setAllSelected = useStore((s) => s.setAllInventorySelected);

  // Derived, not stored: sorting must never mutate inventoryEntries, and a
  // selector must never return a fresh array (see CLAUDE.md's useShallow
  // rule) — so this is a useMemo over the stored array, not part of a selector.
  // The ordering itself lives in object-model.ts, shared with the CSV export.
  const sorted = useMemo(
    () => sortInventoryEntries(entries, sortColumn, sortDirection),
    [entries, sortColumn, sortDirection],
  );

  const allInventoryNumbers = useMemo(() => entries.map((e) => e.inventoryNumber), [entries]);
  const allSelected =
    allInventoryNumbers.length > 0 && allInventoryNumbers.every((inventoryNumber) => selectedIds[inventoryNumber]);

  const headerProps = { sortColumn, sortDirection, onSort: setSort };

  // Escape that no cell used for itself (see TableCells' useEnterAndEscapeKeys)
  // takes the focus out of the table, as clicking outside it would. A dropdown
  // whose list is open never gets this far: the browser closes the list instead.
  const leaveTableOnEscape = (keyEvent: KeyboardEvent<HTMLDivElement>) => {
    if (keyEvent.key !== "Escape" || keyEvent.defaultPrevented) return;
    if (keyEvent.target instanceof HTMLElement) keyEvent.target.blur();
  };

  return (
    <div className={styles.tableWrap} onKeyDown={leaveTableOnEscape}>
      <table className={styles.table}>
        <colgroup>
          <col className={styles.colSelect} />
          <col className={styles.colAvailable} />
          <col className={styles.colColorName} />
          <col className={styles.colColor} />
          <col className={styles.colSize} />
          <col className={styles.colMaterial} />
          <col className={styles.colFinish} />
          <col className={styles.colBrand} />
          <col className={styles.colShortcut} />
          <col className={styles.colNotes} />
        </colgroup>
        <thead>
          <tr>
            <th>
              <input
                type="checkbox"
                checked={allSelected}
                onChange={(e) => setAllSelected(allInventoryNumbers, e.target.checked)}
                aria-label="Select all"
              />
            </th>
            <SortableHeader column="available" label="Available" {...headerProps} />
            <SortableHeader column="colorName" label="Color Name" {...headerProps} />
            <SortableHeader column="color" label="Color" {...headerProps} />
            <SortableHeader column="formFactor" label="Size" {...headerProps} />
            <SortableHeader column="material" label="Material" {...headerProps} />
            <SortableHeader column="finish" label="Finish" {...headerProps} />
            <SortableHeader column="brand" label="Brand" {...headerProps} />
            <SortableHeader column="shortcut" label="Shortcut" {...headerProps} />
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((entry) => (
            <InventoryRow
              key={entry.inventoryNumber}
              entry={entry}
              selected={!!selectedIds[entry.inventoryNumber]}
              // A color missing from the map is in no build.
              buildsUsingColor={
                buildsByInventoryNumber === null ? null : (buildsByInventoryNumber.get(entry.inventoryNumber) ?? [])
              }
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}