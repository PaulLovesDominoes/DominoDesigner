import { useState } from "react";
import { RiUpload2Line } from "@remixicon/react";

import { useStore } from "../../store";
import { isFileDrag } from "../../utils/fileDrop";
import { useBuildModelFile } from "../build-model/file/useBuildModelFile";
import BuildHeader from "./BuildHeader";
import DDObjectsPanel from "./DDObjectsPanel";
import DominoColorPanel from "../domino-coloring/DominoColorPanel";
import ImageMapPanel from "../domino-coloring/image-map/ImageMapPanel";
import ImageColorScopeBar from "../domino-coloring/image-map/ImageColorScopeBar";
import styles from "./Sidebar.module.css";

export default function Sidebar() {
  // Domino coloring mode swaps the whole sidebar to the color panel, which
  // stays fully interactive (unlike the rest of the chrome disabled during
  // the mode elsewhere) — it's the mode's primary control surface.
  const coloringDominoes = useStore((s) => s.activeTool === "colorDominoes");
  // Import and export, used from the build's menu and every element's. Hosted
  // here rather than in a menu, because a menu disappears from the screen as
  // soon as one of its commands is clicked, and the hook's state — the import
  // under way — would disappear with it. The sidebar stays on screen, and is
  // the one component above both kinds of menu.
  const buildModelFile = useBuildModelFile();

  // A file dragged from the computer can be dropped on the sidebar to import
  // it — but not in domino coloring mode, which keeps the rest of the build out
  // of reach (as it does the build's menu, and with it Import), and not while
  // the import's own dialogs are up.
  const acceptsDroppedFile = !coloringDominoes && buildModelFile.dialog === null;
  // Whether a file is being dragged over the sidebar right now, which shows
  // the drop overlay.
  const [fileDraggedOverSidebar, setFileDraggedOverSidebar] = useState(false);

  return (
    <aside
      className={styles.sidebar}
      onDragEnter={(dragEvent) => {
        if (acceptsDroppedFile && isFileDrag(dragEvent.dataTransfer)) setFileDraggedOverSidebar(true);
      }}
    >
      {/* While a file is dragged over the sidebar, an overlay covering all of
          it takes the drag. Being one element with nothing inside it that the
          pointer can land on (see its CSS), it hears "left" only when the drag
          really leaves the sidebar — the sidebar's own rows would each report
          the pointer leaving as it crossed them, and the highlight would
          flicker. */}
      {fileDraggedOverSidebar && acceptsDroppedFile && (
        <div
          className={styles.dropOverlay}
          onDragOver={(dragEvent) => {
            // Tells the browser a drop is allowed here, with the "copy" cursor.
            dragEvent.preventDefault();
            dragEvent.dataTransfer.dropEffect = "copy";
          }}
          onDragLeave={() => setFileDraggedOverSidebar(false)}
          onDrop={(dropEvent) => {
            // Stops the browser opening the file itself.
            dropEvent.preventDefault();
            setFileDraggedOverSidebar(false);
            void buildModelFile.importDroppedFiles(dropEvent.dataTransfer.files);
          }}
        >
          <RiUpload2Line size={32} />
          Drop to import
        </div>
      )}
      {/* The build's name and menu, shown in every mode. */}
      <BuildHeader
        onImport={buildModelFile.importBuildModelFile}
        onExportBuildDesign={buildModelFile.exportBuildDesign}
      />
      {buildModelFile.dialog}
      <div className={styles.panel}>
        {coloringDominoes ? (
          <>
            {/* Both stack above the swatches and show themselves only while image
                mapping mode is on. The bar's Use Colors setting decides what the
                swatches below it do in that mode: on "all" they go inert, since
                nothing there acts on anything; on "selected" they become tick
                boxes choosing which colours a mapping run may use. */}
            <ImageMapPanel />
            <ImageColorScopeBar />
            <DominoColorPanel />
          </>
        ) : (
          <DDObjectsPanel onExportElement={buildModelFile.exportElement} />
        )}
      </div>
    </aside>
  );
}
