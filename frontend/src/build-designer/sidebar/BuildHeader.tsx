import { useState, type MouseEvent } from "react";
import { RiDownload2Line, RiMore2Fill, RiUpload2Line } from "@remixicon/react";

import { useStore } from "@/store";
import BuildNameField from "../build-model/BuildNameField";
import DDObjectMenu, { type DDObjectMenuExtraCommand } from "./DDObjectMenu";
import styles from "./BuildHeader.module.css";

interface Props {
  /** Import a build or element file (useBuildModelFile, hosted by the Sidebar). */
  onImport: () => Promise<void>;
  /** Export the whole build as a file. */
  onExportBuildDesign: () => void;
}

/**
 * The sidebar's top line: the build's name, and the ⋮ menu for the build as a
 * whole.
 *
 * The menu is the build plane's own DDObjectMenu (the build plane is the root
 * of the element hierarchy, and isn't listed as a row of its own below), with
 * Import and Export added at the end.
 */
export default function BuildHeader({ onImport, onExportBuildDesign }: Props) {
  const rootId = useStore((s) => s.rootId);
  // Domino coloring mode keeps the rest of the build out of reach, so the
  // build's menu is too — as the build plane's row was when the hierarchy
  // listed it.
  const coloringDominoes = useStore((s) => s.activeTool === "colorDominoes");
  // Where the open menu hangs from; null while it is closed.
  const [menuAnchor, setMenuAnchor] = useState<DOMRect | null>(null);

  // "Import…" rather than "Import Build Design…": it takes a single element's
  // file as well as a whole build's.
  const buildFileCommands: DDObjectMenuExtraCommand[] = [
    { label: "Import…", icon: RiUpload2Line, onSelect: () => void onImport() },
    { label: "Export Build Design…", icon: RiDownload2Line, onSelect: onExportBuildDesign },
  ];

  return (
    <div className={styles.header}>
      <BuildNameField />
      {!coloringDominoes && (
        <button
          className={`${styles.more} ${menuAnchor ? styles.moreOpen : ""}`}
          onClick={(e: MouseEvent<HTMLButtonElement>) => setMenuAnchor(e.currentTarget.getBoundingClientRect())}
          aria-label="Actions for the build"
          aria-haspopup="menu"
          title="More"
        >
          <RiMore2Fill size={16} />
        </button>
      )}
      {menuAnchor && (
        <DDObjectMenu
          ddObjectId={rootId}
          anchor={menuAnchor}
          onClose={() => setMenuAnchor(null)}
          extraCommands={buildFileCommands}
        />
      )}
    </div>
  );
}
