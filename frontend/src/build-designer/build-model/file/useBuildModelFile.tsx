import { useCallback, useState } from "react";

import { useStore } from "../../../store";
import ConfirmDialog from "../../../components/ConfirmDialog";
import WizardDialog from "../../../components/WizardDialog";
import { downloadFile } from "../../../utils/download";
import { pickFile } from "../../../utils/pickFile";
import type { DDObjectId } from "../../object-types/base";
import { buildModelForElement, importedTopLevelIds, newBuildModelHolding } from "../elementSubtree";
import type { BuildModel } from "../object-model";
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
import { IMPORT_FINISH_LABEL, ImportFinishStep, ImportModeStep, type ImportMode } from "./ImportWizardSteps";

/** The import wizard's steps, in order; ImportSession's `stepIndex` counts through them. */
const IMPORT_STEPS = [
  { label: "Replace or Add" },
  { label: "Map Colors to Your Inventory" },
  { label: "Finish" },
] as const;
const COLORS_STEP_INDEX = 1;
const FINISH_STEP_INDEX = 2;

/**
 * Exporting the build on screen, or one of its elements, as a file, and
 * importing a file — Import and Export on the build's ⋮ menu at the top of the
 * sidebar, Export Element on each element's, and a file dropped on the sidebar.
 *
 * Importing is a wizard (WizardDialog): the file is read and checked in full,
 * and every palette color it uses is matched against the inventory, before
 * anything changes. The user then chooses whether it replaces the build or is
 * added to it, sees the color matches and may change any of them, and confirms
 * on the last step.
 *
 * Returns the commands and `dialog`, whatever is to be shown over the page
 * (null for nothing), which the caller renders. The sidebar hosts this, not a
 * menu: a menu disappears from the screen the moment one of its commands is
 * clicked, and the state held here would disappear with it.
 */
export function useBuildModelFile() {
  // A message the user can only say OK to, such as why a file couldn't be read.
  const [acknowledgeMessage, setAcknowledgeMessage] = useState<string | null>(null);
  const [importSession, setImportSession] = useState<ImportSession | null>(null);

  const exportBuildDesign = useCallback(() => {
    const appState = useStore.getState();
    exportBuildModel(appState.readBuildModel(), "build");
  }, []);

  const exportElement = useCallback((ddObjectId: DDObjectId) => {
    const appState = useStore.getState();
    exportBuildModel(buildModelForElement(appState.readBuildModel(), ddObjectId), "element");
  }, []);

  // Read one file and, if it is a build or element file, open the wizard on it.
  // Shared by the menu's Import (after the file picker) and a file dropped on
  // the sidebar.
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
    // A whole build most likely replaces the one on screen; a single element
    // is most likely meant to join it.
    setImportSession({
      buildModelInPaletteNumbers,
      inventoryProposals: proposeInventoryEntriesForAllPaletteColors(
        buildModelInPaletteNumbers,
        useStore.getState().inventoryEntries,
      ),
      userChoiceByPaletteNumber: new Map(),
      addedColorComment: "",
      importMode: buildModelInPaletteNumbers.kind === "build" ? "replace" : "add",
      stepIndex: 0,
      furthestStepReached: 0,
    });
  }, []);

  /** The menu's Import: ask for a file, then import it. */
  const importBuildModelFile = useCallback(async () => {
    const pickedFile = await pickFile(".json,application/json");
    if (pickedFile) await importBuildFile(pickedFile);
  }, [importBuildFile]);

  /** Files dropped on the sidebar: exactly one is imported, as if it had been picked. */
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
  const finishImport = (session: ImportSession) => {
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
    const importedBuildModel = toInventoryNumbers(imported, importPlan.inventoryNumberByPaletteNumber);
    const topLevelIds = importedTopLevelIds(imported, imported.kind);
    if (session.importMode === "add") {
      appState.addElementsToBuild(importedBuildModel, topLevelIds);
    } else if (imported.kind === "build") {
      appState.loadBuildModel(importedBuildModel);
    } else {
      // An element can't be a build on its own, so it replaces the build with
      // a new one holding it.
      appState.loadBuildModel(newBuildModelHolding(importedBuildModel, topLevelIds));
    }
    appState.setScreen("buildDesigner");
    setImportSession(null);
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
        session={importSession}
        onSessionChange={setImportSession}
        onFinish={() => finishImport(importSession)}
        onCancel={() => setImportSession(null)}
      />
    );
  }

  return { dialog, exportBuildDesign, exportElement, importBuildModelFile, importDroppedFiles };
}

/** Writes `buildModel` as a file and starts its download, named after its root element. */
function exportBuildModel(buildModel: BuildModel, kind: BuildModelJsonKind) {
  const buildModelJson = writeBuildModelJson(buildModel, useStore.getState().inventoryEntries, kind);
  const fileName = buildModelFileName(buildModel.ddObjects[buildModel.rootId].name);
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
  /** Whether the import replaces the build on screen or adds its elements to it. */
  importMode: ImportMode;
  /** Which of IMPORT_STEPS is showing. */
  stepIndex: number;
  /** The furthest of IMPORT_STEPS reached so far; every tab up to it can be clicked. */
  furthestStepReached: number;
}

/** The import wizard itself: the showing step's content, inside WizardDialog. */
function ImportWizard({
  session,
  onSessionChange,
  onFinish,
  onCancel,
}: {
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
  if (session.stepIndex === COLORS_STEP_INDEX) {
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
  } else if (session.stepIndex === FINISH_STEP_INDEX) {
    content = (
      <ImportFinishStep
        importMode={session.importMode}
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
      <ImportModeStep
        kind={imported.kind}
        importedName={importedName}
        importedElementCount={importedElementCount}
        currentBuildName={currentBuildName}
        importMode={session.importMode}
        onImportModeChange={(importMode) => onSessionChange({ ...session, importMode })}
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
