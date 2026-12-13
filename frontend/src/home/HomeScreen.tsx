import { useState } from "react";

import { useStore } from "../store";
import ConfirmDialog from "../components/ConfirmDialog";
import FileDropZone from "../components/FileDropZone";
import { isStorageFullError } from "../storage/database";
import { BUILDS_NOT_KEPT_MESSAGE } from "../storage/StorageUsage";
import { STRUCTURE_DESIGNER_ENABLED } from "../structure-designer/enabled";
import { useBuildModelFile, downloadBuildModel } from "../build-designer/build-model/file/useBuildModelFile";
import {
  deleteStoredBuild,
  duplicateStoredBuild,
  loadStoredBuild,
  renameStoredBuild,
} from "../build-designer/build-model/storage/buildStorage";
import { openNewBuild, openStoredBuild } from "../build-designer/build-model/storage/openBuild";
import type { BuildRecord } from "../build-designer/build-model/storage/buildRecords";
import BuildListRow from "./BuildListRow";
import { useStoredBuildList } from "./useStoredBuildList";
import styles from "./HomeScreen.module.css";

/**
 * The page the app opens on: the list of builds kept in this browser, and the
 * way into everything else — a new build, an import, the inventory.
 *
 * The Build Designer is entered from here, by opening a build, and left by the
 * title bar's Home button. A file dropped anywhere on the page is imported as
 * a build of its own; nothing here ever overwrites a build.
 */
export default function HomeScreen() {
  const storageAvailable = useStore((s) => s.storageAvailable);
  const setScreen = useStore((s) => s.setScreen);
  const { builds, refreshBuildList } = useStoredBuildList();
  const buildModelFile = useBuildModelFile("newBuild", () => void refreshBuildList());
  // The build whose Delete is waiting for the user to confirm it.
  const [buildAwaitingDelete, setBuildAwaitingDelete] = useState<BuildRecord | null>(null);
  // Something went wrong that the user should hear about.
  const [problemMessage, setProblemMessage] = useState<string | null>(null);

  /**
   * Runs one of the list's commands, then reads the list again. A failure is
   * reported rather than thrown, so the page carries on.
   */
  const runListCommand = async (command: () => Promise<unknown>, whatFailed: string) => {
    try {
      await command();
    } catch (error) {
      if (!isStorageFullError(error)) console.error(error);
      setProblemMessage(
        isStorageFullError(error)
          ? `${whatFailed}: the browser's storage for this site is full. Delete builds you no longer need, then try again.`
          : `${whatFailed}. Please try again.`,
      );
    }
    await refreshBuildList();
  };

  const openBuild = (build: BuildRecord) =>
    void runListCommand(async () => {
      if (!(await openStoredBuild(build.designId))) {
        setProblemMessage(`“${build.name}” is no longer stored in this browser.`);
      }
    }, `“${build.name}” couldn't be opened`);

  const exportBuild = (build: BuildRecord) =>
    void runListCommand(async () => {
      const buildModel = await loadStoredBuild(build.designId);
      if (buildModel) downloadBuildModel(buildModel, "build");
    }, `“${build.name}” couldn't be exported`);

  return (
    <FileDropZone
      className={styles.home}
      enabled={buildModelFile.dialog === null}
      dropLabel="Drop to import as a new build"
      onFilesDropped={(droppedFiles) => void buildModelFile.importDroppedFiles(droppedFiles)}
    >
      <div className={styles.page}>
        <header className={styles.header}>
          <h1 className={styles.title}>My Builds</h1>
          <div className={styles.headerActions}>
            <button className={`${styles.button} ${styles.primaryButton}`} onClick={() => void openNewBuild()}>
              New Build
            </button>
            <button className={styles.button} onClick={() => void buildModelFile.importBuildModelFile()}>
              Import…
            </button>
            <button className={styles.button} onClick={() => setScreen("dominoInventory")}>
              Domino Inventory
            </button>
            {/* Unfinished, so only in builds with its flag on (structure-designer/enabled.ts). */}
            {STRUCTURE_DESIGNER_ENABLED && (
              <button className={styles.button} onClick={() => setScreen("structureDesigner")}>
                Structure Designer
              </button>
            )}
          </div>
        </header>

        {/* Nothing while the list is still being read, then the list or a welcome. */}
        {builds !== null &&
          (builds.length > 0 ? (
            <ul className={styles.list}>
              {/* One row per stored build, most recently changed first. */}
              {builds.map((build) => (
                <BuildListRow
                  key={build.designId}
                  build={build}
                  onOpen={() => openBuild(build)}
                  onRename={(name) =>
                    void runListCommand(() => renameStoredBuild(build.designId, name), `“${build.name}” couldn't be renamed`)
                  }
                  onDuplicate={() =>
                    void runListCommand(() => duplicateStoredBuild(build.designId), `“${build.name}” couldn't be copied`)
                  }
                  onExport={() => exportBuild(build)}
                  onDelete={() => setBuildAwaitingDelete(build)}
                />
              ))}
            </ul>
          ) : (
            <div className={styles.welcome}>
              {storageAvailable ? (
                <>
                  <p>You have no builds yet.</p>
                  <p>
                    Start one with <strong>New Build</strong>, or bring one in with <strong>Import…</strong> — or
                    drop a build file anywhere on this page.
                  </p>
                </>
              ) : (
                <p>
                  This browser isn't letting Domino Designer save, so there is no list of builds. New Build and
                  Import still work, but nothing is kept once this tab closes.
                </p>
              )}
            </div>
          ))}

        {/* Always shown. The space the builds use is in the About box. */}
        <p className={styles.storageNote}>{BUILDS_NOT_KEPT_MESSAGE}</p>
      </div>

      {buildModelFile.dialog}

      {buildAwaitingDelete && (
        <ConfirmDialog
          message={`Delete “${buildAwaitingDelete.name}”?\n\nThis can not be undone. Export it first if you might want it back.`}
          confirmLabel="Delete"
          cancelLabel="Cancel"
          onConfirm={() => {
            const designId = buildAwaitingDelete.designId;
            const name = buildAwaitingDelete.name;
            setBuildAwaitingDelete(null);
            void runListCommand(() => deleteStoredBuild(designId), `“${name}” couldn't be deleted`);
          }}
          onCancel={() => setBuildAwaitingDelete(null)}
        />
      )}

      {problemMessage && (
        <ConfirmDialog message={problemMessage} cancelLabel="OK" onCancel={() => setProblemMessage(null)} />
      )}
    </FileDropZone>
  );
}
