import { useCallback, useEffect, useMemo, useState } from "react";
import { RiAddLine, RiDeleteBinLine, RiDownloadLine, RiFileCopyLine, RiUploadLine } from "@remixicon/react";

import ConfirmDialog from "../components/ConfirmDialog";
import {
  inventoryNumbersInUse,
  type BuildUsingColor,
} from "../build-designer/build-model/storage/buildStorage";
import InventoryTable from "./InventoryTable";
import OtherDominoesTable from "./OtherDominoesTable";
import { ownedInventoryEntries } from "./object-model";
import { useInventoryCsv, type InventoryCsvPrompt } from "./useInventoryCsv";
import { useStore } from "../store";
import styles from "./DominoInventoryScreen.module.css";

/**
 * The Domino Inventory screen, in two tabs: My Dominoes, the colors the user
 * owns, and Other Dominoes, the ones they don't — deleted, left out of an
 * uploaded inventory, or brought in by an imported build.
 *
 * On opening it looks through every stored build for the colors their dominoes
 * use, so the Other Dominoes tab can say where each is used and only let one
 * be deleted for good once no build uses it, and My Dominoes can lock the size
 * of a color a build uses. Nothing else changes the stored
 * builds while this screen is showing — it is reached only from Home — so the
 * one look stays true, except after a Replace in Builds, which looks again.
 */
export default function DominoInventoryScreen() {
  const addInventoryEntry = useStore((s) => s.addInventoryEntry);
  const moveToOtherDominoes = useStore((s) => s.moveToOtherDominoes);
  const duplicateInventoryEntries = useStore((s) => s.duplicateInventoryEntries);
  const selectedIds = useStore((s) => s.inventorySelectedIds);
  const inventoryEntries = useStore((s) => s.inventoryEntries);
  const { prompt: csvPrompt, dismissPrompt: dismissCsvPrompt, uploadInventoryCsv, downloadInventoryCsv } =
    useInventoryCsv();
  // The delete or duplicate button's question, while it is being asked.
  const [toolbarPrompt, setToolbarPrompt] = useState<InventoryCsvPrompt | null>(null);
  const [activeTab, setActiveTab] = useState<"myDominoes" | "otherDominoes">("myDominoes");
  // Which builds use each color; null until the stored builds have been read.
  const [buildsByInventoryNumber, setBuildsByInventoryNumber] = useState<Map<
    number,
    BuildUsingColor[]
  > | null>(null);

  // Reads which colors the stored builds use.
  const lookAtStoredBuilds = useCallback(async () => {
    try {
      setBuildsByInventoryNumber(await inventoryNumbersInUse());
    } catch (error) {
      // Left null, which keeps every permanent delete switched off: without
      // knowing which colors are used, one could strand a build's dominoes.
      console.error("Could not read which colors the stored builds use", error);
    }
  }, []);

  useEffect(() => {
    void lookAtStoredBuilds();
  }, [lookAtStoredBuilds]);

  const ownedCount = useMemo(() => ownedInventoryEntries(inventoryEntries).length, [inventoryEntries]);
  const otherDominoesCount = inventoryEntries.length - ownedCount;

  // A record's keys always come back as strings, even when it was keyed by number.
  const selectedInventoryNumbers = Object.keys(selectedIds).map(Number);

  const onDuplicateInventoryEntries = () => {
    if (selectedInventoryNumbers.length === 0) return;
    const selectedCount = selectedInventoryNumbers.length;
    setToolbarPrompt({
      message:
        `${selectedCount === 1 ? "1 domino inventory entry" : `${selectedCount} domino inventory entries`} ` +
        "will be duplicated. This cannot be undone.",
      confirmLabel: "Duplicate",
      cancelLabel: "Cancel",
      onConfirm: () => {
        duplicateInventoryEntries(selectedInventoryNumbers);
        setToolbarPrompt(null);
      },
    });
  };

  const onDeleteInventoryEntry = () => {
    if (selectedInventoryNumbers.length === 0) return;
    const selectedCount = selectedInventoryNumbers.length;
    setToolbarPrompt({
      message:
        `The ${selectedCount === 1 ? "selected color" : `${selectedCount} selected colors`} will move to the ` +
        "Other Dominoes tab, where you can restore them or delete them permanently.",
      confirmLabel: "Continue",
      cancelLabel: "Cancel",
      onConfirm: () => {
        moveToOtherDominoes(selectedInventoryNumbers);
        setToolbarPrompt(null);
      },
    });
  };

  // Only one of the two can be open at a time, since each is raised by a button behind the other.
  const prompt = toolbarPrompt ?? csvPrompt;
  const dismissPrompt = toolbarPrompt ? () => setToolbarPrompt(null) : dismissCsvPrompt;

  return (
    <div className={styles.screen}>
      <div className={styles.tabs} role="tablist">
        <button
          className={`${styles.tab} ${activeTab === "myDominoes" ? styles.activeTab : ""}`}
          role="tab"
          aria-selected={activeTab === "myDominoes"}
          onClick={() => setActiveTab("myDominoes")}
        >
          My Dominoes
        </button>
        <button
          className={`${styles.tab} ${activeTab === "otherDominoes" ? styles.activeTab : ""}`}
          role="tab"
          aria-selected={activeTab === "otherDominoes"}
          onClick={() => setActiveTab("otherDominoes")}
          title="Colors you don't own: deleted ones, and those from other people's builds"
        >
          Other Dominoes ({otherDominoesCount})
        </button>
      </div>

      {activeTab === "otherDominoes" ? (
        <OtherDominoesTable
          buildsByInventoryNumber={buildsByInventoryNumber}
          onBuildsChanged={() => void lookAtStoredBuilds()}
        />
      ) : (
        <>
          <div className={styles.toolbar}>
            <button className={styles.toolbarButton} onClick={addInventoryEntry}>
              <RiAddLine size={16} /> New
            </button>
            <button
              className={styles.toolbarButton}
              onClick={onDeleteInventoryEntry}
              disabled={selectedInventoryNumbers.length === 0}
              aria-label="Delete selected"
              title="Move the selected colors to Other Dominoes"
            >
              <RiDeleteBinLine size={16} />
            </button>
            {/* A toolbar button acting on the checked rows, like Delete, rather
                than a button on every row, which the table has no room for. */}
            <button
              className={styles.toolbarButton}
              onClick={onDuplicateInventoryEntries}
              disabled={selectedInventoryNumbers.length === 0}
              aria-label="Duplicate selected"
              title="Duplicate the selected colors"
            >
              <RiFileCopyLine size={16} />
            </button>
            <button
              className={styles.toolbarButton}
              onClick={uploadInventoryCsv}
              title="Replace the whole inventory from a CSV file"
            >
              <RiUploadLine size={16} /> Upload CSV
            </button>
            <button
              className={styles.toolbarButton}
              onClick={downloadInventoryCsv}
              disabled={ownedCount === 0}
              title="Save the inventory as a CSV file"
            >
              <RiDownloadLine size={16} /> Download CSV
            </button>
          </div>
          <InventoryTable buildsByInventoryNumber={buildsByInventoryNumber} />
        </>
      )}

      {prompt && (
        <ConfirmDialog
          message={prompt.message}
          label={prompt.label}
          confirmLabel={prompt.confirmLabel}
          cancelLabel={prompt.cancelLabel}
          onConfirm={prompt.onConfirm}
          onCancel={dismissPrompt}
          width={prompt.width ?? "wide"}
        />
      )}
    </div>
  );
}
