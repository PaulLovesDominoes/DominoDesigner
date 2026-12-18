import { useMemo, useState } from "react";
import { RiDeleteBinLine } from "@remixicon/react";

import ConfirmDialog from "../components/ConfirmDialog";
import type { BuildUsingColor } from "../build-designer/build-model/storage/buildStorage";
import { useStore } from "../store";
import ReplaceInBuildsDialog from "./ReplaceInBuildsDialog";
import {
  brandLabel,
  finishLabel,
  formFactorLabel,
  otherDominoesEntries,
  type InventoryEntry,
} from "./object-model";
import tableStyles from "./InventoryTable.module.css";
import styles from "./OtherDominoesTable.module.css";

interface Props {
  /**
   * Which builds use each color, from the screen's last look at the stored
   * builds; null while it is still looking.
   */
  buildsByInventoryNumber: ReadonlyMap<number, BuildUsingColor[]> | null;
  /** A Replace in Builds has finished: the builds need looking at again. */
  onBuildsChanged: () => void;
}

/**
 * The Other Dominoes tab: colors the user doesn't own, or no longer does
 * (InventoryEntry's `inOtherDominoes`). Read-only, apart from the three things
 * each row offers: Restore puts it in My Dominoes; Replace in Builds repaints
 * its dominoes, in every stored build, with a color the user owns; and the
 * trash can deletes it for good — the only thing in the app that does, and
 * only once no stored build uses it.
 */
export default function OtherDominoesTable({ buildsByInventoryNumber, onBuildsChanged }: Props) {
  const allEntries = useStore((s) => s.inventoryEntries);
  const restoreToMyDominoes = useStore((s) => s.restoreToMyDominoes);
  const deleteOtherDominoes = useStore((s) => s.deleteOtherDominoes);
  // Replace in Builds rewrites the stored builds, so without storage there is nothing for it to do.
  const storageAvailable = useStore((s) => s.storageAvailable);
  const otherDominoEntries = useMemo(
    () => [...otherDominoesEntries(allEntries)].sort((first, second) => first.colorName.localeCompare(second.colorName)),
    [allEntries],
  );
  // The color whose Replace in Builds dialog is open, if any.
  const [replacingEntry, setReplacingEntry] = useState<InventoryEntry | null>(null);
  // The color whose permanent delete is being asked about, if any.
  const [deletingEntry, setDeletingEntry] = useState<InventoryEntry | null>(null);

  const buildsUsing = (inventoryEntry: InventoryEntry) =>
    buildsByInventoryNumber?.get(inventoryEntry.inventoryNumber) ?? [];

  if (otherDominoEntries.length === 0) {
    return (
      <p className={styles.emptyMessage}>
        This tab is for domino colors you've recently deleted, or those which may belong to other people (from an
        import, for example).
      </p>
    );
  }

  return (
    <div className={tableStyles.tableWrap}>
      <table className={`${tableStyles.table} ${styles.table}`}>
        <colgroup>
          <col className={styles.colSwatch} />
          <col className={styles.colColorName} />
          <col className={styles.colSize} />
          <col className={styles.colFinish} />
          <col className={styles.colBrand} />
          <col className={styles.colGdcid} />
          <col />
          <col className={styles.colActions} />
        </colgroup>
        <thead>
          <tr>
            <th />
            <th>Color Name</th>
            <th>Size</th>
            <th>Finish</th>
            <th>Brand</th>
            <th>GDCID</th>
            <th>Used in</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {/* One row per color in Other Dominoes. */}
          {otherDominoEntries.map((otherDominoEntry) => {
            const buildNames = buildsUsing(otherDominoEntry).map((build) => build.name);
            // Deleting a color a stored build uses would leave its dominoes
            // naming no color at all, so the trash can waits until none does.
            const canDelete = buildsByInventoryNumber !== null && buildNames.length === 0;
            return (
              <tr key={otherDominoEntry.inventoryNumber} className={tableStyles.row}>
                <td>
                  <span className={styles.swatch} style={{ background: otherDominoEntry.color }} />
                </td>
                <td title={otherDominoEntry.colorName}>{otherDominoEntry.colorName}</td>
                <td>{formFactorLabel(otherDominoEntry.formFactor)}</td>
                <td>{finishLabel(otherDominoEntry.finish)}</td>
                <td>{brandLabel(otherDominoEntry.brand)}</td>
                <td title={otherDominoEntry.gdcid}>{otherDominoEntry.gdcid}</td>
                <td title={buildNames.join(", ")}>
                  {buildsByInventoryNumber === null ? "…" : buildNames.join(", ")}
                </td>
                <td>
                  {/* A div inside the cell, since a cell made a flex box stops being a table cell. */}
                  <div className={styles.actions}>
                    <button
                      className={styles.actionButton}
                      onClick={() => restoreToMyDominoes([otherDominoEntry.inventoryNumber])}
                      title="Put this color back in My Dominoes"
                    >
                      Restore
                    </button>
                    <button
                      className={styles.actionButton}
                      onClick={() => setReplacingEntry(otherDominoEntry)}
                      disabled={!storageAvailable || buildNames.length === 0}
                      title={
                        storageAvailable
                          ? "Repaint this color's dominoes, in every build, with a color you own"
                          : "Needs browser storage, which isn't available"
                      }
                    >
                      Replace in Builds…
                    </button>
                    <button
                      className={styles.actionButton}
                      onClick={() => setDeletingEntry(otherDominoEntry)}
                      disabled={!canDelete}
                      aria-label="Delete permanently"
                      title={
                        canDelete
                          ? "Delete permanently"
                          : buildsByInventoryNumber === null
                            ? "Checking which builds use this color…"
                            : "Used in builds — replace it there first"
                      }
                    >
                      <RiDeleteBinLine size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {replacingEntry && (
        <ReplaceInBuildsDialog
          otherDominoEntry={replacingEntry}
          buildsUsingColor={buildsUsing(replacingEntry)}
          onClose={() => {
            setReplacingEntry(null);
            onBuildsChanged();
          }}
        />
      )}
      {deletingEntry && (
        <ConfirmDialog
          message={`Delete “${deletingEntry.colorName}” permanently? This cannot be undone.`}
          confirmLabel="Delete"
          cancelLabel="Cancel"
          onConfirm={() => {
            deleteOtherDominoes([deletingEntry.inventoryNumber]);
            setDeletingEntry(null);
          }}
          onCancel={() => setDeletingEntry(null)}
        />
      )}
    </div>
  );
}
