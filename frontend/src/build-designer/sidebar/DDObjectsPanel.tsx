import { useEffect, useRef, useState, type MouseEvent } from "react";
import {
  RiArrowDownSLine,
  RiArrowRightSLine,
  RiDownload2Line,
  RiMore2Fill,
} from "@remixicon/react";

import { useStore } from "@/store";
import { getDDObjectIcon, isDDObjectSelectable } from "@/build-designer/object-types/registry";
import type { DDObjectId } from "@/build-designer/object-types/base";
import DDObjectMenu from "./DDObjectMenu";
import styles from "./DDObjectsPanel.module.css";

// Indent applied per level of depth, in px.
const INDENT = 14;

/**
 * How long after a click on a selected element's name renaming begins, in ms.
 * Long enough for the second click of a double-click to arrive first and call
 * it off, so a double-click opens Properties without a text box flashing up.
 * Browsers don't tell a page the system's own double-click time; this matches
 * Windows' default, the same delay File Explorer waits before renaming.
 */
const RENAME_DELAY_MS = 500;

interface RowProps {
  ddObjectId: DDObjectId;
  depth: number;
  /** Export one element as a file (useBuildModelFile, hosted by the Sidebar). */
  onExportElement: (ddObjectId: DDObjectId) => void;
}

/**
 * One row of the hierarchy: the DDObject's type icon, its user-friendly name and
 * a hover-revealed actions button. DDObjects that can have children render a
 * folder-style expand/collapse chevron and recurse into them.
 */
function ObjectRow({ ddObjectId, depth, onExportElement }: RowProps) {
  const ddObject = useStore((s) => s.ddObjects[ddObjectId]);
  const selected = useStore((s) => s.selectedDDObjectId === ddObjectId);
  const selectDDObject = useStore((s) => s.selectDDObject);
  const openProperties = useStore((s) => s.openProperties);
  const renameDDObject = useStore((s) => s.renameDDObject);
  const [expanded, setExpanded] = useState(true);
  // Anchor rect of the "more" button while its menu is open; null = closed.
  const [menuAnchor, setMenuAnchor] = useState<DOMRect | null>(null);
  // The name being typed while renaming in place, or null when not renaming.
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  // Whether this row was already selected when the current click's button went
  // down. Read at the click, by which time the click has selected it anyway.
  const wasSelectedAtPressRef = useRef(false);
  // The timer that will start renaming, while one is waiting to fire.
  const renameTimerRef = useRef<number | null>(null);

  const cancelPendingRename = () => {
    if (renameTimerRef.current !== null) window.clearTimeout(renameTimerRef.current);
    renameTimerRef.current = null;
  };
  // A timer left waiting when the row goes away would rename a row that is gone.
  useEffect(() => cancelPendingRename, []);

  // A DDObject may be removed from the store while a parent still lists it.
  if (!ddObject) return null;

  const children = "children" in ddObject ? ddObject.children : [];
  const hasChildren = children.length > 0;
  const Icon = getDDObjectIcon(ddObject.type);
  const selectable = isDDObjectSelectable(ddObject);

  const openMenu = (e: MouseEvent<HTMLButtonElement>) =>
    setMenuAnchor(e.currentTarget.getBoundingClientRect());

  // Clicking the row selects the DDObject — except on the chevron/⋯ buttons,
  // which keep their own behaviour (same closest("button") guard the properties
  // dialog uses for its drag handle). Non-selectable types (the root plane) are
  // inert.
  //
  // A click on the name of a row that was *already* selected renames the
  // element in place, as in a file manager: the first click selects, a later
  // one renames. Renaming waits RENAME_DELAY_MS, so the second click of a
  // double-click can call it off.
  const onRowClick = (e: MouseEvent<HTMLDivElement>) => {
    const clickTarget = e.target as HTMLElement;
    // The rename text box is inside the row; clicks in it are its own.
    if (clickTarget.closest("button, input")) return;
    if (!selectable) return;
    selectDDObject(ddObjectId);

    // e.detail counts the clicks in a quick series: 1 for a lone click.
    const loneClickOnSelectedName =
      e.detail === 1 && wasSelectedAtPressRef.current && !!clickTarget.closest("[data-element-name]");
    if (!loneClickOnSelectedName) return;
    cancelPendingRename();
    renameTimerRef.current = window.setTimeout(() => {
      renameTimerRef.current = null;
      const s = useStore.getState();
      // Only if the row is still the selected one, and the properties dialog
      // isn't open: its Cancel puts back the whole element as the dialog found
      // it, which would quietly undo a rename made meanwhile.
      const stillSelected = s.selectedDDObjectId === ddObjectId;
      const element = s.ddObjects[ddObjectId];
      if (stillSelected && element && s.editingDDObjectId === null) setNameDraft(element.name);
    }, RENAME_DELAY_MS);
  };

  // Double-clicking a row opens the element's properties. Coloring its dominoes
  // is a double-click on the element itself, on the canvas (SelectionTool.tsx's
  // PickPlane), or a command on the row's menu.
  const onRowDoubleClick = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, input")) return;
    // The first click of the pair may have started the wait to rename.
    cancelPendingRename();
    openProperties(ddObjectId);
  };

  // Ends renaming: Enter or clicking away keeps the new name, Escape doesn't.
  const finishRename = (keep: boolean) => {
    if (keep && nameDraft !== null) renameDDObject(ddObjectId, nameDraft);
    setNameDraft(null);
  };

  return (
    <>
      <div
        className={`${styles.row} ${selected ? styles.selected : ""}`}
        style={{ paddingLeft: depth * INDENT }}
        onPointerDown={() => {
          wasSelectedAtPressRef.current = selected;
        }}
        onClick={onRowClick}
        onDoubleClick={onRowDoubleClick}
      >
        {hasChildren ? (
          <button
            className={styles.chevron}
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? "Collapse" : "Expand"}
            aria-expanded={expanded}
          >
            {expanded ? (
              <RiArrowDownSLine size={14} />
            ) : (
              <RiArrowRightSLine size={14} />
            )}
          </button>
        ) : (
          <span className={styles.chevronSpacer} />
        )}
        <Icon size={16} className={styles.icon} />
        {nameDraft === null ? (
          // data-element-name marks the name for onRowClick, which renames only
          // on a click that lands here.
          <span className={styles.name} data-element-name="">
            {ddObject.name}
          </span>
        ) : (
          <input
            className={styles.nameInput}
            value={nameDraft}
            autoFocus
            // Puts the whole name under the cursor, ready to be typed over.
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={() => finishRename(true)}
            onKeyDown={(e) => {
              // Kept from the window-level keyboard handlers behind this —
              // SelectionTool's Delete, which would delete the element, and
              // the Build Designer's Ctrl chords (undo, copy, paste).
              e.stopPropagation();
              if (e.key === "Enter") finishRename(true);
              else if (e.key === "Escape") finishRename(false);
            }}
            aria-label="Element name"
          />
        )}
        <button
          className={`${styles.more} ${menuAnchor ? styles.moreOpen : ""}`}
          onClick={openMenu}
          aria-label={`Actions for ${ddObject.name}`}
          aria-haspopup="menu"
          title="More"
        >
          <RiMore2Fill size={14} />
        </button>
      </div>

      {menuAnchor && (
        <DDObjectMenu
          ddObjectId={ddObjectId}
          anchor={menuAnchor}
          onClose={() => setMenuAnchor(null)}
          extraCommands={[
            { label: "Export Element…", icon: RiDownload2Line, onSelect: () => onExportElement(ddObjectId) },
          ]}
        />
      )}

      {hasChildren &&
        expanded &&
        children.map((childId) => (
          <ObjectRow key={childId} ddObjectId={childId} depth={depth + 1} onExportElement={onExportElement} />
        ))}
    </>
  );
}

/**
 * The sidebar's list of elements: the build plane's children, each with its
 * own children beneath it. Driven by the store, so it updates automatically as
 * DDObjects are created.
 *
 * The build plane itself — the root of the hierarchy — has no row. It is the
 * build as a whole, shown by BuildHeader above this list, whose ⋮ menu is the
 * build plane's.
 */
export default function DDObjectsPanel({
  onExportElement,
}: {
  /** Export one element as a file (useBuildModelFile, hosted by the Sidebar). */
  onExportElement: (ddObjectId: DDObjectId) => void;
}) {
  const rootDDObject = useStore((s) => s.ddObjects[s.rootId]);
  const selectDDObject = useStore((s) => s.selectDDObject);
  const topLevelDDObjectIds = rootDDObject && "children" in rootDDObject ? rootDDObject.children : [];

  return (
    <div
      className={styles.tree}
      // A click on the blank space below the rows (the container itself, not a
      // row) deselects; row clicks select and don't reach here.
      onClick={(e) => {
        if (e.target === e.currentTarget) selectDDObject(null);
      }}
    >
      {topLevelDDObjectIds.length === 0 ? (
        <span className={styles.empty}>No elements yet</span>
      ) : (
        // One row per element on the build plane, each recursing into its children.
        topLevelDDObjectIds.map((ddObjectId) => (
          <ObjectRow key={ddObjectId} ddObjectId={ddObjectId} depth={0} onExportElement={onExportElement} />
        ))
      )}
    </div>
  );
}