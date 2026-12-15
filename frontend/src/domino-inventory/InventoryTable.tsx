import { useMemo } from "react";
import { RiArrowDownSLine, RiArrowUpSLine } from "@remixicon/react";

import { useStore } from "../store";
import { ColorCell, NumberCell, SelectCell, TextCell } from "./TableCells";
import { FORM_FACTOR_IDS } from "../form-factors/registry";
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

function InventoryRow({ entry, selected }: { entry: InventoryEntry; selected: boolean }) {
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
        <SelectCell
          value={entry.formFactor}
          options={FORM_FACTOR_IDS}
          labelOf={formFactorLabel}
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

export default function InventoryTable() {
  const entries = useStore((s) => s.inventoryEntries);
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

  return (
    <div className={styles.tableWrap}>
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
            <InventoryRow key={entry.inventoryNumber} entry={entry} selected={!!selectedIds[entry.inventoryNumber]} />
          ))}
        </tbody>
      </table>
    </div>
  );
}