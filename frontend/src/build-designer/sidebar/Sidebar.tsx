import { useStore } from "../../store";
import FileDropZone from "../../components/FileDropZone";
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
  // the one component above both kinds of menu. An import here always adds to
  // the build on screen; opening another build is done from the Home page.
  const buildModelFile = useBuildModelFile("currentBuild");

  return (
    <aside className={styles.sidebar}>
      {/* A file dragged from the computer can be dropped anywhere on the
          sidebar to import it — but not in domino coloring mode, which keeps
          the rest of the build out of reach (as it does the build's menu, and
          with it Import), and not while the import's own dialogs are up. */}
      <FileDropZone
        className={styles.content}
        enabled={!coloringDominoes && buildModelFile.dialog === null}
        dropLabel="Drop to add to this build"
        onFilesDropped={(droppedFiles) => void buildModelFile.importDroppedFiles(droppedFiles)}
      >
        {/* The build's name and menu, shown in every mode. */}
        <BuildHeader
          onImport={buildModelFile.importBuildModelFile}
          onExportBuildDesign={buildModelFile.exportBuildDesign}
        />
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
      </FileDropZone>
      {buildModelFile.dialog}
    </aside>
  );
}
