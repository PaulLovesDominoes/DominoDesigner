import { useState } from "react";
import { RiDeleteBin6Line, RiDownload2Line, RiEdit2Line, RiFileCopyLine } from "@remixicon/react";

import type { BuildRecord } from "../build-designer/build-model/storage/buildRecords";
import styles from "./HomeScreen.module.css";

interface Props {
  build: BuildRecord;
  onOpen: () => void;
  onRename: (name: string) => void;
  onDuplicate: () => void;
  onExport: () => void;
  onDelete: () => void;
}

/**
 * One build in the Home page's list: its name, which opens it, what it holds
 * and when it last changed, and buttons for the rest. Rename turns the name
 * into a text box in place; Enter or clicking away keeps the new name, Escape
 * keeps the old one.
 */
export default function BuildListRow({ build, onOpen, onRename, onDuplicate, onExport, onDelete }: Props) {
  // The name being typed while renaming; null while not renaming.
  const [draftName, setDraftName] = useState<string | null>(null);

  const finishRenaming = () => {
    if (draftName !== null && draftName !== build.name) onRename(draftName);
    setDraftName(null);
  };

  const elementCountText = `${build.elementCount} ${build.elementCount === 1 ? "element" : "elements"}`;
  const updatedText = new Date(build.description.updated).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <li className={styles.row}>
      {draftName === null ? (
        <button className={styles.buildName} onClick={onOpen} title="Open in the Build Designer">
          {build.name}
        </button>
      ) : (
        <input
          className={styles.renameInput}
          value={draftName}
          autoFocus
          aria-label="New name for the build"
          onChange={(e) => setDraftName(e.target.value)}
          onBlur={finishRenaming}
          onKeyDown={(e) => {
            if (e.key === "Enter") finishRenaming();
            else if (e.key === "Escape") setDraftName(null);
          }}
        />
      )}

      <span className={styles.buildDetails}>
        {elementCountText} · Changed {updatedText}
      </span>

      <div className={styles.rowActions}>
        <button className={styles.iconButton} onClick={() => setDraftName(build.name)} title="Rename" aria-label="Rename">
          <RiEdit2Line size={18} />
        </button>
        <button className={styles.iconButton} onClick={onDuplicate} title="Duplicate" aria-label="Duplicate">
          <RiFileCopyLine size={18} />
        </button>
        <button className={styles.iconButton} onClick={onExport} title="Export…" aria-label="Export">
          <RiDownload2Line size={18} />
        </button>
        <button className={styles.iconButton} onClick={onDelete} title="Delete…" aria-label="Delete">
          <RiDeleteBin6Line size={18} />
        </button>
      </div>
    </li>
  );
}
