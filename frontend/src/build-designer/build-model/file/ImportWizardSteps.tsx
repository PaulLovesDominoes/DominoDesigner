import { MAX_NOTES_LENGTH } from "../../../domino-inventory/object-model";
import type { BuildModelJsonKind } from "./buildModelJson";
import styles from "./ImportWizardSteps.module.css";

/** Whether an import replaces the build on screen or adds its elements to it. */
export type ImportMode = "replace" | "add";

/** The wizard's last button, named here because the Finish step's text tells the user to click it. */
export const IMPORT_FINISH_LABEL = "Import Now";

/** The import wizard's first step: what the file holds, and whether to replace the build or add to it. */
export function ImportModeStep({
  kind,
  importedName,
  importedElementCount,
  currentBuildName,
  importMode,
  onImportModeChange,
}: {
  /** Whether the file holds a whole build or a single element. */
  kind: BuildModelJsonKind;
  importedName: string;
  /** How many elements an Add would put on the build plane. */
  importedElementCount: number;
  currentBuildName: string;
  importMode: ImportMode;
  onImportModeChange: (importMode: ImportMode) => void;
}) {
  const fileDescription =
    kind === "build"
      ? `A build: “${importedName}”, with ${countOf(importedElementCount, "element")}.`
      : `An element: “${importedName}”.`;

  return (
    <div className={styles.step}>
      <p className={styles.paragraph}>{fileDescription}</p>

      <label className={styles.choice}>
        <input
          type="radio"
          name="importMode"
          checked={importMode === "replace"}
          onChange={() => onImportModeChange("replace")}
        />
        <span>
          <span className={styles.choiceLabel}>Replace current build</span>
          <span className={styles.details}>
            {kind === "build"
              ? `Replaces “${currentBuildName}” with “${importedName}”.`
              : `Replaces “${currentBuildName}” with a new build holding “${importedName}”.`}{" "}
            This can't be undone.
          </span>
        </span>
      </label>

      <label className={styles.choice}>
        <input
          type="radio"
          name="importMode"
          checked={importMode === "add"}
          onChange={() => onImportModeChange("add")}
        />
        <span>
          <span className={styles.choiceLabel}>Add elements to current build</span>
          <span className={styles.details}>
            Placed where they were in the original, even if they overlap what is already there;
            move them afterwards if needed. The build plane grows to hold them if it has to.
          </span>
        </span>
      </label>
    </div>
  );
}

/** The import wizard's last step: what is about to happen, and the comment for colors added to the inventory. */
export function ImportFinishStep({
  importMode,
  kind,
  importedName,
  importedElementCount,
  currentBuildName,
  addedColorCount,
  addedColorComment,
  onAddedColorCommentChange,
}: {
  importMode: ImportMode;
  kind: BuildModelJsonKind;
  importedName: string;
  importedElementCount: number;
  currentBuildName: string;
  /** How many colors the import adds to the inventory. */
  addedColorCount: number;
  /** Given, as their notes, to every inventory entry the import adds. */
  addedColorComment: string;
  onAddedColorCommentChange: (addedColorComment: string) => void;
}) {
  // What happens to the build.
  let buildSentence: string;
  if (importMode === "add") {
    buildSentence = `This will add ${countOf(importedElementCount, "element")} to “${currentBuildName}”.`;
  } else if (kind === "build") {
    buildSentence = `This will replace “${currentBuildName}” with “${importedName}”.`;
  } else {
    buildSentence = `This will replace “${currentBuildName}” with a new build holding “${importedName}”.`;
  }

  // Whether it can be taken back.
  const undoSentence =
    importMode === "add"
      ? `Undo removes the elements again${addedColorCount > 0 ? "; colors added to your inventory stay" : ""}.`
      : "This can not be undone.";

  // What happens to the inventory.
  const inventorySentence =
    addedColorCount === 0
      ? "Every color is matched to one already in your inventory."
      : `This will add ${countOf(addedColorCount, "color")} to your inventory.`;

  return (
    <div className={styles.step}>
      <p className={styles.paragraph}>Click “{IMPORT_FINISH_LABEL}” to complete the import.</p>

      <p className={styles.paragraph}>{buildSentence}</p>

      <p className={importMode === "replace" ? `${styles.paragraph} ${styles.warning}` : styles.paragraph}>
        {undoSentence}
      </p>

      {/* Below the line, the inventory: what it gains, and the comment for what it gains. */}
      <hr className={styles.divider} />

      <p className={styles.paragraph}>{inventorySentence}</p>

      {/* Only when there is something to comment on. */}
      {addedColorCount > 0 && (
        <label className={styles.comment}>
          Comment to add for new dominoes added to the inventory
          <input
            value={addedColorComment}
            maxLength={MAX_NOTES_LENGTH}
            placeholder={`For example: From “${importedName}”`}
            onChange={(e) => onAddedColorCommentChange(e.target.value)}
          />
        </label>
      )}
    </div>
  );
}

/** "1 element", "3 elements". */
function countOf(count: number, noun: string): string {
  return `${count} ${count === 1 ? noun : `${noun}s`}`;
}
