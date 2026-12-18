import { createElement, useCallback, useState, type ReactNode } from "react";

import { downloadTextFile } from "../utils/download";
import { pickFile } from "../utils/pickFile";
import { useStore } from "../store";
import { encodeInventoryCsv, parseInventoryCsv } from "./inventoryCsv";
import InventoryUploadSummary, { uploadQuestion } from "./InventoryUploadSummary";
import { ownedInventoryEntries, sortInventoryEntries } from "./object-model";

/**
 * The two CSV buttons' behaviour, kept out of DominoInventoryScreen so that
 * screen stays a layout file — the same split Toolbar.tsx makes with the tool
 * groups it hosts.
 *
 * Uploading is deliberately a look-then-agree flow: the file is picked and read
 * in full, and what it would do is spelled out with real numbers, before
 * anything is replaced. That is only possible because inventoryCsv.ts works out
 * the whole new inventory without touching the store.
 */

/** Everything ConfirmDialog needs except onCancel, which the screen supplies. */
export interface InventoryCsvPrompt {
  message: ReactNode;
  /** The dialog's spoken name, needed when `message` isn't plain text. */
  label?: string;
  confirmLabel?: string;
  cancelLabel: string;
  onConfirm?: () => void;
  /** Wider than ConfirmDialog's usual "wide", for the upload's long summary. */
  width?: "wide" | "extraWide";
}

export function useInventoryCsv() {
  const [prompt, setPrompt] = useState<InventoryCsvPrompt | null>(null);
  const dismissPrompt = useCallback(() => setPrompt(null), []);

  const downloadInventoryCsv = useCallback(() => {
    const state = useStore.getState();
    // Written in the order the table is showing, so the file matches what the
    // user is looking at rather than whatever order the store happens to hold.
    // (encodeInventoryCsv leaves Other Dominoes out itself.)
    const ordered = sortInventoryEntries(
      state.inventoryEntries,
      state.inventorySortColumn,
      state.inventorySortDirection,
    );
    // Reached straight from the click, which is the only time a browser trusts
    // a download it did not start itself.
    downloadTextFile(
      encodeInventoryCsv(ordered),
      "Domino Inventory.csv",
      "text/csv;charset=utf-8",
    );
  }, []);

  const uploadInventoryCsv = useCallback(async () => {
    // Both, because the picker filters by name on some systems and by declared
    // type on others, and a .csv saved by a spreadsheet may carry either.
    const file = await pickFile(".csv,text/csv");
    if (!file) return;

    let text: string;
    try {
      text = await readTextFile(file);
    } catch (error) {
      setPrompt(acknowledge(error instanceof Error ? error.message : `Could not read ${file.name}.`));
      return;
    }

    const { inventoryEntries: existing, nextInventoryNumber } = useStore.getState();
    const result = parseInventoryCsv(text, existing, nextInventoryNumber);

    if (result.fatal) {
      setPrompt(acknowledge(`${result.fatal}\n\nNothing has been changed.`));
      return;
    }

    const existingOwnedCount = ownedInventoryEntries(existing).length;
    setPrompt({
      // createElement is what JSX turns into; this file is .ts, so it is written out.
      message: createElement(InventoryUploadSummary, { fileName: file.name, existingOwnedCount, upload: result }),
      label: uploadQuestion(file.name, existingOwnedCount, ownedInventoryEntries(result.entries).length),
      width: "extraWide",
      confirmLabel: "Replace",
      cancelLabel: "Cancel",
      onConfirm: () => {
        useStore.getState().replaceInventory(result.entries, result.nextInventoryNumber);
        setPrompt(null);
      },
    });
  }, []);

  return { prompt, dismissPrompt, uploadInventoryCsv, downloadInventoryCsv };
}

/**
 * The one-button form, for telling the user something they can only say OK to.
 * Leaving confirmLabel and onConfirm out is what ConfirmDialog reads as
 * acknowledge-only.
 */
function acknowledge(message: string): InventoryCsvPrompt {
  return { message, cancelLabel: "OK" };
}

/** Reads a picked file as UTF-8 text. Any byte-order mark is parseCsv's problem. */
function readTextFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(file);
  });
}