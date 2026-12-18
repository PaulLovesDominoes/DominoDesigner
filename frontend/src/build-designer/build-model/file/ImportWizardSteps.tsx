import { MAX_NOTES_LENGTH } from "../../../domino-inventory/object-model";
import type { BuildModelJsonKind } from "./buildModelJson";
import styles from "./ImportWizardSteps.module.css";

/**
 * Where an import goes: into a new build of its own (on the Home page), or
 * added to the build open in the Build Designer.
 */
export type ImportDestination = "newBuild" | "currentBuild";

/** The wizard's last button, named here because the Finish step's text tells the user to click it. */
export const IMPORT_FINISH_LABEL = "Import Now";

/** The import wizard's last step: what is about to happen, and the comment for colors added to the inventory. */
export function ImportFinishStep({
  destination,
  kind,
  importedName,
  importedElementCount,
  currentBuildName,
  addedColorCount,
  addedColorComment,
  onAddedColorCommentChange,
}: {
  destination: ImportDestination;
  kind: BuildModelJsonKind;
  importedName: string;
  /** How many elements an import into the current build adds to it. */
  importedElementCount: number;
  currentBuildName: string;
  /** How many colors the import adds to the inventory. */
  addedColorCount: number;
  /** Given, as their notes, to every inventory entry the import adds. */
  addedColorComment: string;
  onAddedColorCommentChange: (addedColorComment: string) => void;
}) {
  // What happens to the builds.
  let buildSentence: string;
  if (destination === "currentBuild") {
    buildSentence = `This will add ${countOf(importedElementCount, "element")} to “${currentBuildName}”.`;
  } else if (kind === "build") {
    buildSentence = `This will add the build “${importedName}” to My Builds.`;
  } else {
    buildSentence = `This will add a new build holding “${importedName}” to My Builds.`;
  }

  // Whether it can be taken back: elements added to the open build can be;
  // a new build needs no undo, since it can simply be deleted.
  const undoSentence =
    destination === "currentBuild"
      ? `Undo removes the elements again${addedColorCount > 0 ? "; colors added to Other Dominoes stay" : ""}.`
      : null;

  // What happens to the inventory. New colors go to Other Dominoes, since
  // nothing says the user owns them.
  const inventorySentence =
    addedColorCount === 0
      ? "Every color is matched to one already in your inventory."
      : `This will add ${countOf(addedColorCount, "color")} to Other Dominoes in your inventory, where you ` +
        `can move ${addedColorCount === 1 ? "it" : "them"} to My Dominoes if you own ${addedColorCount === 1 ? "it" : "them"}.`;

  return (
    <div className={styles.step}>
      <p className={styles.paragraph}>Click “{IMPORT_FINISH_LABEL}” to complete the import.</p>

      <p className={styles.paragraph}>{buildSentence}</p>

      {undoSentence && <p className={styles.paragraph}>{undoSentence}</p>}

      {/* Below the line, the inventory: what it gains, and the comment for what it gains. */}
      <hr className={styles.divider} />

      <p className={styles.paragraph}>{inventorySentence}</p>

      {/* Only when there is something to comment on. */}
      {addedColorCount > 0 && (
        <label className={styles.comment}>
          Comment to add for new dominoes added to Other Dominoes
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
