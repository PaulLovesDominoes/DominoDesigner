import { useState, type MouseEvent } from "react";
import {
  RiArrowDownSLine,
  RiArrowRightSLine,
  RiDownload2Line,
  RiMore2Fill,
} from "@remixicon/react";

import { useStore } from "@/store";
import { getDDObjectIcon, isDDObjectSelectable, isDominoColorable } from "@/build-designer/object-types/registry";
import type { DDObjectId } from "@/build-designer/object-types/base";
import DDObjectMenu from "./DDObjectMenu";
import styles from "./DDObjectsPanel.module.css";

// Indent applied per level of depth, in px.
const INDENT = 14;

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
  const enterDominoColoring = useStore((s) => s.enterDominoColoring);
  const [expanded, setExpanded] = useState(true);
  // Anchor rect of the "more" button while its menu is open; null = closed.
  const [menuAnchor, setMenuAnchor] = useState<DOMRect | null>(null);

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
  const onRowClick = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    if (selectable) selectDDObject(ddObjectId);
  };

  // Double-click a domino-colorable row to jump straight into domino coloring
  // mode, mirroring the canvas's PickPlane double-click (SelectionTool.tsx).
  // Only reachable while the sidebar is enabled, i.e. before entering the mode
  // — the sidebar is disabled for its whole duration (Sidebar.tsx).
  const onRowDoubleClick = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    if (isDominoColorable(ddObject)) enterDominoColoring(ddObjectId);
  };

  return (
    <>
      <div
        className={`${styles.row} ${selected ? styles.selected : ""}`}
        style={{ paddingLeft: depth * INDENT }}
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
        <span className={styles.name}>{ddObject.name}</span>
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