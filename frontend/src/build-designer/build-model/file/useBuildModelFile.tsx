import { useCallback, useState } from "react";

import { useStore } from "../../../store";
import ConfirmDialog from "../../../components/ConfirmDialog";
import WizardDialog from "../../../components/WizardDialog";
import { isStorageFullError } from "../../../storage/database";
import { downloadFile } from "../../../utils/download";
import { pickFile } from "../../../utils/pickFile";
import type { DDObjectId } from "../../object-types/base";
import { buildModelForElement, importedTopLevelIds, newBuildModelHolding } from "../elementSubtree";
import { saveWholeBuild } from "../storage/buildStorage";
import { newDesignId, resolveActiveColorIds, type BuildModel } from "../object-model";
import { buildModelForExport, withOriginsFromFile } from "../elementOrigin";
import { BuildFileError, type BuildModelInPaletteNumbers, type BuildModelJsonKind } from "./buildModelJson";
import { writeBuildModelJson } from "./writeBuildModelJson";
import { readBuildModelJson, toInventoryNumbers } from "./readBuildModelJson";
import { buildModelFileName, decodeBuildModelFile, encodeBuildModelFile } from "./buildModelFile";
import {
  buildImportPlan,
  proposeInventoryEntriesForAllPaletteColors,
  type InventoryProposalForPaletteColor,
  type UserChoiceForPaletteColor,
} from "./matchPalette";
import ImportColorsTable from "./ImportColorsTable";
import { IMPORT_FINISH_LABEL, ImportFinishStep, type ImportDestination } from "./ImportWizardSteps";

/**
 * The import wizard's steps, in order; ImportSession's `stepIndex` counts
 * through them. The colors step comes first, and the finish step last.
 */
const IMPORT_STEPS = [{ label: "Map Colors to Your Inventory" }, { label: "Finish" }] as const;
const FINISH_STEP_INDEX = 1;

/**
 * Importing a build or element file, and exporting the build on screen or one
 * of its elements as a file.
 *
 * Where an import goes is `destination`:
 * - **"newBuild"**, on the Home page: it is stored as a build of its own, and
 *   `onNewBuildSaved` is called so the list can show it. Nothing is overwritten.
 * - **"currentBuild"**, in the Build Designer: its elements are added to the
 *   build on screen, as one step that can be undone. Opening a different build
 *   is done from the Home page, never by an import.
 *
 * Importing is a wizard (WizardDialog): the file is read and checked in full,
 * and every palette color it uses is matched against the inventory, before
 * anything changes. The user sees the color matches and may change any of
 * them, then confirms on the last step.
 *
 * Returns the commands and `dialog`, whatever is to be shown over the page
 * (null for nothing), which the caller renders. Host it in a component that
 * stays on screen — the sidebar, the Home page — never in a menu: a menu
 * disappears the moment one of its commands is clicked, and the state held
 * here would disappear with it.
 */
export function useBuildModelFile(destination: ImportDestination, onNewBuildSaved?: () => void) {
  // A message the user can only say OK to, such as why a file couldn't be read.
  const [acknowledgeMessage, setAcknowledgeMessage] = useState<string | null>(null);
  const [importSession, setImportSession] = useState<ImportSession | null>(null);

  const exportBuildDesign = useCallback(() => {
    downloadBuildModel(useStore.getState().readBuildModel());
  }, []);

  const exportElement = useCallback((ddObjectId: DDObjectId) => {
    downloadBuildModel(useStore.getState().readBuildModel(), ddObjectId);
  }, []);

  // Read one file and, if it is a build or element file, open the wizard on it.
  // Shared by Import (after the file picker) and a dropped file.
  const importBuildFile = useCallback(async (buildFile: File) => {
    // Read and check the whole file first; nothing changes if it fails.
    let buildModelInPaletteNumbers: BuildModelInPaletteNumbers;
    try {
      const buildModelJson = decodeBuildModelFile(await buildFile.arrayBuffer());
      buildModelInPaletteNumbers = readBuildModelJson(buildModelJson);
    } catch (error) {
      // A BuildFileError's message is written for the user. Anything else is
      // a bug or a failure to read the file at all, and says less.
      if (!(error instanceof BuildFileError)) console.error(error);
      const reason =
        error instanceof BuildFileError ? error.message : `${buildFile.name} couldn't be read.`;
      setAcknowledgeMessage(`${reason}\n\nNothing has been changed.`);
      return;
    }

    // Propose an inventory entry for every palette color, and open the wizard.
    setImportSession({
      buildModelInPaletteNumbers,
      inventoryProposals: proposeInventoryEntriesForAllPaletteColors(
        buildModelInPaletteNumbers,
        useStore.getState().inventoryEntries,
      ),
      userChoiceByPaletteNumber: new Map(),
      addedColorComment: "",
      stepIndex: 0,
      furthestStepReached: 0,
    });
  }, []);

  /** Import: ask for a file, then import it. */
  const importBuildModelFile = useCallback(async () => {
    const pickedFile = await pickFile(".json,application/json");
    if (pickedFile) await importBuildFile(pickedFile);
  }, [importBuildFile]);

  /** Files dropped on the page: exactly one is imported, as if it had been picked. */
  const importDroppedFiles = useCallback(
    async (droppedFiles: FileList) => {
      if (droppedFiles.length !== 1) {
        setAcknowledgeMessage("Drop one file at a time to import it.\n\nNothing has been changed.");
        return;
      }
      await importBuildFile(droppedFiles[0]);
    },
    [importBuildFile],
  );

  /** The user pressed Import Now: add any new inventory entries, then the build or its elements. */
  const finishImport = async (session: ImportSession) => {
    setImportSession(null);

    const appState = useStore.getState();
    const importPlan = buildImportPlan(
      session.inventoryProposals,
      session.userChoiceByPaletteNumber,
      appState.inventoryEntries,
      appState.nextInventoryNumber,
      session.addedColorComment,
    );
    // The inventory first, so every inventory number the build is about to
    // name exists.
    if (importPlan.addedInventoryEntries.length > 0) {
      appState.addInventoryEntries(importPlan.addedInventoryEntries, importPlan.nextInventoryNumber);
    }

    const imported = session.buildModelInPaletteNumbers;
    // Every element keeps the origin it arrives with, and one from a file
    // written before origins existed is given one here, wherever the import goes.
    const importedBuildModel = withOriginsFromFile(
      toInventoryNumbers(imported, importPlan.inventoryNumberByPaletteNumber),
      imported.kind,
    );
    const topLevelIds = importedTopLevelIds(imported, imported.kind);

    if (destination === "currentBuild") {
      appState.addElementsToBuild(importedBuildModel, topLevelIds);
      return;
    }

    // A build of its own. An element can't be a build by itself, so it
    // becomes a new build holding it.
    const newBuildWithAnyActiveColors =
      imported.kind === "build" ? importedBuildModel : newBuildModelHolding(importedBuildModel, topLevelIds);
    // A build using no colors arrives with every color active ("all"). It is
    // stored without being loaded, so that is turned into a list here, from the
    // inventory as it is now — read afresh, since `appState` was read before
    // the import's own colors were added — or a color added to the inventory
    // later would wrongly be active in it too.
    //
    // It gets a design id of its own, never the file's. The sender's copy keeps
    // that id, and both copies go on to add elements numbered from the same
    // counter, so sharing it would let two different elements carry the same
    // design id and element id in their origins. (The origins already stamped
    // above name the file's id, which is right: that is where they were made.)
    //
    // Its last-changed time becomes now, so it shows on Home as just changed
    // and at the top of the list, rather than with whenever the sender last
    // edited it. When it was created stays as the file says.
    const newBuild = {
      ...newBuildWithAnyActiveColors,
      description: {
        ...newBuildWithAnyActiveColors.description,
        id: newDesignId(),
        updated: new Date().toISOString(),
      },
      activeColorIds: resolveActiveColorIds(
        newBuildWithAnyActiveColors.activeColorIds,
        useStore.getState().inventoryEntries,
      ),
    };
    if (!appState.storageAvailable) {
      // With nowhere to store it, it is opened instead, so the import isn't lost.
      appState.loadBuildModel(newBuild);
      appState.setScreen("buildDesigner");
      return;
    }
    try {
      await saveWholeBuild(newBuild);
      onNewBuildSaved?.();
    } catch (error) {
      if (!isStorageFullError(error)) console.error("Couldn't store the imported build.", error);
      setAcknowledgeMessage(
        isStorageFullError(error)
          ? "The build couldn't be stored: the browser's storage for this site is full. " +
              "Delete builds you no longer need, then import it again."
          : "The build couldn't be stored. Please try importing it again.",
      );
    }
  };

  // Whichever dialog is up: a message, or the import wizard.
  let dialog: React.ReactNode = null;
  if (acknowledgeMessage !== null) {
    dialog = (
      <ConfirmDialog
        message={acknowledgeMessage}
        cancelLabel="OK"
        onCancel={() => setAcknowledgeMessage(null)}
      />
    );
  } else if (importSession) {
    dialog = (
      <ImportWizard
        destination={destination}
        session={importSession}
        onSessionChange={setImportSession}
        onFinish={() => void finishImport(importSession)}
        onCancel={() => setImportSession(null)}
      />
    );
  }

  return { dialog, exportBuildDesign, exportElement, importBuildModelFile, importDroppedFiles };
}

/**
 * Writes a build as a file and starts its download — the whole build, or with
 * `elementId`, just that element and everything beneath it. The file is named
 * after what it holds.
 *
 * Every export goes through here, so every file credits the user's own work to
 * Your Name (buildModelForExport, elementOrigin.ts). That is done before the
 * element is cut out, so the element's origin names the build it was made in.
 */
export function downloadBuildModel(build: BuildModel, elementId?: DDObjectId) {
  const { inventoryEntries, yourName } = useStore.getState();
  const buildForExport = buildModelForExport(build, yourName);
  const kind: BuildModelJsonKind = elementId === undefined ? "build" : "element";
  const exported = elementId === undefined ? buildForExport : buildModelForElement(buildForExport, elementId);
  const buildModelJson = writeBuildModelJson(exported, inventoryEntries, kind);
  const fileName = buildModelFileName(exported.ddObjects[exported.rootId].name);
  downloadFile(encodeBuildModelFile(buildModelJson), fileName);
}

/** An import under way: the file as read, and what the user has made of it so far. */
interface ImportSession {
  /** The imported build or element, its colors still in the file's palette numbers. */
  buildModelInPaletteNumbers: BuildModelInPaletteNumbers;
  /** One per palette color: the inventory entry proposed for it, and the alternatives. */
  inventoryProposals: InventoryProposalForPaletteColor[];
  /** The rows the user changed, by palette number; the rest keep their proposal. */
  userChoiceByPaletteNumber: Map<number, UserChoiceForPaletteColor>;
  /** Given, as their notes, to every inventory entry the import adds. */
  addedColorComment: string;
  /** Which of IMPORT_STEPS is showing. */
  stepIndex: number;
  /** The furthest of IMPORT_STEPS reached so far; every tab up to it can be clicked. */
  furthestStepReached: number;
}

/** The import wizard itself: the showing step's content, inside WizardDialog. */
function ImportWizard({
  destination,
  session,
  onSessionChange,
  onFinish,
  onCancel,
}: {
  destination: ImportDestination;
  session: ImportSession;
  onSessionChange: (session: ImportSession) => void;
  onFinish: () => void;
  onCancel: () => void;
}) {
  const currentBuildName = useStore((s) => s.ddObjects[s.rootId]?.name ?? "");
  const imported = session.buildModelInPaletteNumbers;
  const importedName = imported.ddObjects[imported.rootId].name;
  const importedElementCount = importedTopLevelIds(imported, imported.kind).length;

  let content: React.ReactNode;
  if (session.stepIndex === FINISH_STEP_INDEX) {
    content = (
      <ImportFinishStep
        destination={destination}
        kind={imported.kind}
        importedName={importedName}
        importedElementCount={importedElementCount}
        currentBuildName={currentBuildName}
        addedColorCount={countAddedInventoryEntries(session)}
        addedColorComment={session.addedColorComment}
        onAddedColorCommentChange={(addedColorComment) => onSessionChange({ ...session, addedColorComment })}
      />
    );
  } else {
    content = (
      <ImportColorsTable
        importedName={importedName}
        inventoryProposals={session.inventoryProposals}
        userChoiceByPaletteNumber={session.userChoiceByPaletteNumber}
        onUserChoice={(paletteNumber, userChoice) =>
          onSessionChange({
            ...session,
            userChoiceByPaletteNumber: new Map(session.userChoiceByPaletteNumber).set(paletteNumber, userChoice),
          })
        }
      />
    );
  }

  return (
    <WizardDialog
      title={`Import “${importedName}”`}
      steps={IMPORT_STEPS}
      currentStepIndex={session.stepIndex}
      furthestStepReached={session.furthestStepReached}
      onStepChange={(stepIndex) =>
        onSessionChange({
          ...session,
          stepIndex,
          furthestStepReached: Math.max(session.furthestStepReached, stepIndex),
        })
      }
      content={content}
      finishLabel={IMPORT_FINISH_LABEL}
      onFinish={onFinish}
      onCancel={onCancel}
      // Room for the color table's several columns.
      width="extraWide"
    />
  );
}

/** How many inventory entries the import would add, as the user's choices stand. */
function countAddedInventoryEntries(session: ImportSession): number {
  const appState = useStore.getState();
  // Worked out only to count them; finishImport works the plan out again from
  // the store as it is at that moment.
  const { addedInventoryEntries } = buildImportPlan(
    session.inventoryProposals,
    session.userChoiceByPaletteNumber,
    appState.inventoryEntries,
    appState.nextInventoryNumber,
    session.addedColorComment,
  );
  return addedInventoryEntries.length;
}
