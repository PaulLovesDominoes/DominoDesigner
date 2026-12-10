import { useEffect, useRef, useState } from "react";

import { useStore } from "../../store";
import styles from "./BuildNameField.module.css";

/**
 * The build's name at the top of the sidebar (in BuildHeader), renamed by
 * clicking it. A build's name is its build plane's name, and this is the only
 * place it is edited.
 *
 * Shown as plain text until clicked, then as a text box: Enter or clicking
 * away keeps the new name, Escape puts the old one back. The name is also what
 * an exported build's file is called, and it is put in the browser tab's
 * title, so several tabs can be told apart.
 *
 * It can't be renamed in domino coloring mode. A rename is recorded for undo,
 * and Cancel in that mode throws away the mode's history, which is only safe
 * because nothing but colors and the picture can change there.
 */
export default function BuildNameField() {
  const buildName = useStore((s) => s.ddObjects[s.rootId]?.name ?? "");
  const renameBuild = useStore((s) => s.renameBuild);
  const coloringDominoes = useStore((s) => s.activeTool === "colorDominoes");
  // What is being typed, or null when the name isn't being edited.
  const [draft, setDraft] = useState<string | null>(null);

  // The page's own title, read once, so the tab reads "<build> — <page title>"
  // without the page title being written out a second time here.
  const pageTitle = useRef(document.title);
  useEffect(() => {
    document.title = `${buildName} — ${pageTitle.current}`;
  }, [buildName]);

  if (draft === null || coloringDominoes) {
    return (
      <button
        className={styles.name}
        onClick={() => setDraft(buildName)}
        disabled={coloringDominoes}
        title={coloringDominoes ? buildName : `${buildName} — click to rename`}
      >
        {buildName}
      </button>
    );
  }

  const finish = (keep: boolean) => {
    if (keep) renameBuild(draft);
    setDraft(null);
  };

  return (
    <input
      className={styles.input}
      value={draft}
      autoFocus
      // Puts the whole name under the cursor, ready to be typed over.
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        // Kept from the rest of the page. The keyboard handlers behind this —
        // the Build Designer's Ctrl chords (undo, copy, paste) and domino
        // coloring's swatch shortcut keys — listen on the whole window, and
        // would otherwise act on the build while a name is being typed.
        e.stopPropagation();
        if (e.key === "Enter") finish(true);
        else if (e.key === "Escape") finish(false);
      }}
      aria-label="Build name"
    />
  );
}
