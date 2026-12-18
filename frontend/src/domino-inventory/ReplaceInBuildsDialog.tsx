import { Fragment, useMemo, useState } from "react";

import ModalDialog, { ModalButton } from "../components/ModalDialog";
import InventoryEntryPicker from "../build-designer/build-model/file/InventoryEntryPicker";
import {
  replaceColorInStoredBuild,
  type BuildUsingColor,
} from "../build-designer/build-model/storage/buildStorage";
import { perceptualOklabDistance } from "../build-designer/domino-coloring/color-distance/perceptualOklab";
import { useStore } from "../store";
import { hexToRgbBytes } from "../utils/color";
import { formFactorLabel, ownedInventoryEntries, type InventoryEntry } from "./object-model";
import styles from "./ReplaceInBuildsDialog.module.css";

interface Props {
  /** The color in Other Dominoes to replace. */
  otherDominoEntry: InventoryEntry;
  /** Every stored build with dominoes of that color. */
  buildsUsingColor: readonly BuildUsingColor[];
  /**
   * The dialog is finished, whether or not anything was replaced. The screen
   * then looks again at which colors the builds use, which is what lets the
   * color be deleted once no build is left using it.
   */
  onClose: () => void;
}

/** Which build is being rewritten, while the replace runs. */
interface ReplaceProgress {
  buildIndex: number;
  buildName: string;
}

/**
 * The Other Dominoes tab's Replace in Builds: repaints every domino of a color
 * in Other Dominoes, in every stored build, with a color the user owns. The
 * color itself stays in Other Dominoes, to be deleted there by hand. It goes
 * through three states in the one dialog:
 * 1. choosing the replacement, with what it will do spelled out;
 * 2. a progress bar while each build is rewritten, one at a time, each in its
 *    own transaction, so a failure leaves the others done and that one whole;
 * 3. if any build failed, saying which, so the replace can be run again.
 *
 * Only a color of the same size can stand in, since an element's size can
 * never change.
 */
export default function ReplaceInBuildsDialog({ otherDominoEntry, buildsUsingColor, onClose }: Props) {
  const inventoryEntries = useStore((s) => s.inventoryEntries);

  // The owned colors of the same size, nearest color first.
  const replacementCandidates = useMemo(() => {
    const sameSizeEntries = ownedInventoryEntries(inventoryEntries).filter(
      (inventoryEntry) => inventoryEntry.formFactor === otherDominoEntry.formFactor,
    );
    const otherColorInOklab = perceptualOklabDistance.sample(...hexToRgbBytes(otherDominoEntry.color));
    // Each candidate's distance from the color being replaced, worked out once.
    const distanceByInventoryNumber = new Map(
      perceptualOklabDistance
        .prepare(sameSizeEntries)
        .map((preparedColor) => [
          preparedColor.inventoryNumber,
          perceptualOklabDistance.distanceTo(preparedColor, otherColorInOklab),
        ]),
    );
    return [...sameSizeEntries].sort(
      (first, second) =>
        distanceByInventoryNumber.get(first.inventoryNumber)! - distanceByInventoryNumber.get(second.inventoryNumber)!,
    );
  }, [inventoryEntries, otherDominoEntry]);

  const [replacementNumber, setReplacementNumber] = useState<number | null>(
    replacementCandidates[0]?.inventoryNumber ?? null,
  );
  const [progress, setProgress] = useState<ReplaceProgress | null>(null);
  // The builds that could not be rewritten; null until the replace has run.
  const [failedBuildNames, setFailedBuildNames] = useState<string[] | null>(null);

  const replacementEntry = replacementCandidates.find(
    (inventoryEntry) => inventoryEntry.inventoryNumber === replacementNumber,
  );
  const buildNames = buildsUsingColor.map((build) => build.name);

  const runReplace = async () => {
    if (!replacementEntry) return;
    const failed: string[] = [];
    // One build at a time, so the progress bar can say which.
    for (let buildIndex = 0; buildIndex < buildsUsingColor.length; buildIndex++) {
      const build = buildsUsingColor[buildIndex];
      setProgress({ buildIndex, buildName: build.name });
      try {
        await replaceColorInStoredBuild(
          build.designId,
          otherDominoEntry.inventoryNumber,
          replacementEntry.inventoryNumber,
        );
      } catch (error) {
        console.error(`Replace in Builds failed for "${build.name}"`, error);
        failed.push(build.name);
      }
    }
    setProgress(null);
    // Nothing more to say when every build was rewritten.
    if (failed.length === 0) onClose();
    else setFailedBuildNames(failed);
  };

  // While running: no way out, since the builds are part-way rewritten. Each
  // build is quick, so this lasts moments.
  if (progress) {
    return (
      <ModalDialog title="Replace in Builds" onDismiss={() => {}} footer={null}>
        <p className={styles.message}>
          Rewriting <em>{progress.buildName}</em> ({progress.buildIndex + 1} of {buildsUsingColor.length})…
        </p>
        <progress className={styles.progressBar} value={progress.buildIndex} max={buildsUsingColor.length} />
      </ModalDialog>
    );
  }

  // Finished, with failures.
  if (failedBuildNames) {
    return (
      <ModalDialog
        title="Replace in Builds"
        onDismiss={onClose}
        footer={
          <ModalButton primary onClick={onClose} autoFocus>
            OK
          </ModalButton>
        }
      >
        <p className={styles.message}>
          <BuildNamesInWords buildNames={failedBuildNames} /> could not be changed. The other builds have been
          changed. Try again, or open {failedBuildNames.length === 1 ? "that build" : "those builds"} and repaint
          its “{otherDominoEntry.colorName}” dominoes there.
        </p>
      </ModalDialog>
    );
  }

  // Choosing the replacement.
  return (
    <ModalDialog
      title={`Replace “${otherDominoEntry.colorName}” in Builds`}
      width="wide"
      onDismiss={onClose}
      footer={
        <>
          {replacementEntry && (
            <ModalButton primary onClick={() => void runReplace()}>
              Replace
            </ModalButton>
          )}
          <ModalButton primary={!replacementEntry} onClick={onClose} autoFocus>
            Cancel
          </ModalButton>
        </>
      }
    >
      {replacementCandidates.length === 0 || replacementNumber === null ? (
        <p className={styles.message}>
          You have no {formFactorLabel(otherDominoEntry.formFactor)} colors to replace it with. Add one on the My
          Dominoes tab first.
        </p>
      ) : (
        <>
          <div className={styles.chooseRow}>
            <span>Replace with</span>
            <InventoryEntryPicker
              currentChoice={replacementNumber}
              selectableInventoryEntries={replacementCandidates}
              offerNewColor={false}
              onChoose={(userChoice) => {
                if (userChoice !== "new") setReplacementNumber(userChoice);
              }}
            />
          </div>
          <p className={styles.message}>
            Every “{otherDominoEntry.colorName}” domino in <BuildNamesInWords buildNames={buildNames} /> becomes “
            {replacementEntry?.colorName}”, and “{replacementEntry?.colorName}” is made active in{" "}
            {buildNames.length === 1 ? "that build" : "each of them"}.
          </p>
          <p className={styles.message}>
            This cannot be undone. “{otherDominoEntry.colorName}” stays in Other Dominoes, where you can delete it once no
            build uses it.
          </p>
        </>
      )}
    </ModalDialog>
  );
}

/**
 * Build names as words — "A, B and C" — each in italics, so a run of names
 * that themselves contain commas and "and" still reads as a list. The same
 * joining as utils/listInWords.ts, which makes plain text only.
 */
function BuildNamesInWords({ buildNames }: { buildNames: readonly string[] }) {
  return (
    <>
      {/* Each name, after the comma or "and" that joins it to the one before. */}
      {buildNames.map((buildName, nameIndex) => (
        <Fragment key={nameIndex}>
          {nameIndex === 0 ? "" : nameIndex === buildNames.length - 1 ? " and " : ", "}
          <em>{buildName}</em>
        </Fragment>
      ))}
    </>
  );
}
