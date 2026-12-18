import { FORM_FACTOR_IDS, type FormFactorId } from "../../../form-factors/registry";
import {
  BRAND_LABELS,
  FINISH_LABELS,
  MATERIAL_LABELS,
  formFactorLabel,
} from "../../../domino-inventory/object-model";
import type {
  InventoryMatchReason,
  InventoryProposalForPaletteColor,
  UserChoiceForPaletteColor,
} from "./matchPalette";
import type { BuildModelJsonPaletteEntry } from "./buildModelJson";
import InventoryEntryPicker from "./InventoryEntryPicker";
import styles from "./ImportColorsTable.module.css";

interface Props {
  /** The name of the build design or element being imported. */
  importedName: string;
  /** One per palette color: the inventory entry proposed for it, and the alternatives. */
  inventoryProposals: readonly InventoryProposalForPaletteColor[];
  /** The rows the user has changed, by palette number; every other row keeps its proposal. */
  userChoiceByPaletteNumber: ReadonlyMap<number, UserChoiceForPaletteColor>;
  onUserChoice: (paletteNumber: number, userChoice: UserChoiceForPaletteColor) => void;
}

/** How each reason for a proposal is described in its row. */
const MATCH_REASON_LABELS: Record<InventoryMatchReason, string> = {
  gdcid: "Same color ID",
  sameColor: "Same color",
  sameName: "Same name",
  close: "Close color",
  new: "Added to Other Dominoes",
  unusable: "Unknown size",
};

/**
 * The import wizard's Colors step: one row per palette color the imported
 * file uses, saying which inventory entry it was matched to and letting the
 * user change that.
 *
 * Shown inside WizardDialog, which supplies the buttons and stops every key
 * from reaching the page's own keyboard handlers, while letting the dialog's
 * own controls (the swatch dropdowns) answer them first.
 */
export default function ImportColorsTable({
  importedName,
  inventoryProposals,
  userChoiceByPaletteNumber,
  onUserChoice,
}: Props) {
  const paletteColorCount = inventoryProposals.length;
  if (paletteColorCount === 0) {
    return (
      <p className={styles.intro}>
        “{importedName}” has no colored dominoes, so there are no colors to match.
      </p>
    );
  }
  return (
    <div className={styles.body}>
      <p className={styles.intro}>
        “{importedName}” uses {paletteColorCount} {paletteColorCount === 1 ? "color" : "colors"}.
        Each has been matched to a color in your inventory, or will be added to your Other Dominoes as a new one.
        Change any of them below.
      </p>

      <table className={styles.table}>
        <thead>
          <tr>
            <th>In the build design</th>
            <th className={styles.count}>Dominoes</th>
            <th>Matched by</th>
            <th>Becomes</th>
          </tr>
        </thead>
        <tbody>
          {/* One row per palette color. */}
          {inventoryProposals.map((inventoryProposal) => (
            <PaletteColorRow
              key={inventoryProposal.paletteNumber}
              inventoryProposal={inventoryProposal}
              userChoice={userChoiceByPaletteNumber.get(inventoryProposal.paletteNumber)}
              onUserChoice={(userChoice) => onUserChoice(inventoryProposal.paletteNumber, userChoice)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One palette color's row: the color as the file describes it, and the inventory entry it becomes. */
function PaletteColorRow({
  inventoryProposal,
  userChoice,
  onUserChoice,
}: {
  inventoryProposal: InventoryProposalForPaletteColor;
  /** What the user set this row to, or undefined while it still shows the proposal. */
  userChoice: UserChoiceForPaletteColor | undefined;
  onUserChoice: (userChoice: UserChoiceForPaletteColor) => void;
}) {
  const { paletteEntry } = inventoryProposal;

  // First column: the palette color as the imported file describes it.
  const paletteColorCell = (
    <td>
      <div className={styles.colorCell}>
        <span className={styles.swatch} style={{ background: `#${paletteEntry.hex}` }} />
        <div>
          <div>{paletteEntry.name}</div>
          <div className={styles.details}>{describePaletteColorKind(paletteEntry)}</div>
        </div>
      </div>
    </td>
  );

  // An unusable palette color has nothing to choose: it can be neither
  // matched nor added.
  if (inventoryProposal.matchReason === "unusable") {
    return (
      <tr>
        {paletteColorCell}
        <td className={styles.count}>{inventoryProposal.dominoCountUsingPaletteColor}</td>
        <td>{MATCH_REASON_LABELS.unusable}</td>
        <td className={styles.details}>Can't be used; its dominoes come in unassigned</td>
      </tr>
    );
  }

  // What the row is set to: the user's choice if they made one, else the proposal.
  const proposedChoice: UserChoiceForPaletteColor = inventoryProposal.proposedInventoryNumber ?? "new";
  const currentChoice = userChoice ?? proposedChoice;

  // The proposal's reason while the row still shows the proposal; otherwise
  // it says the user picked it.
  let matchReasonLabel: string;
  if (currentChoice === proposedChoice) matchReasonLabel = MATCH_REASON_LABELS[inventoryProposal.matchReason];
  else matchReasonLabel = currentChoice === "new" ? MATCH_REASON_LABELS.new : "Your choice";

  return (
    <tr>
      {paletteColorCell}
      <td className={styles.count}>{inventoryProposal.dominoCountUsingPaletteColor}</td>
      <td>{matchReasonLabel}</td>
      <td>
        <div className={styles.colorCell}>
          <InventoryEntryPicker
            currentChoice={currentChoice}
            selectableInventoryEntries={inventoryProposal.selectableInventoryEntries}
            onChoose={onUserChoice}
          />
        </div>
        {currentChoice === "new" && inventoryProposal.fieldsAddedAsOther.length > 0 && (
          <div className={styles.details}>
            Unknown {inventoryProposal.fieldsAddedAsOther.join(" and ")}, added as Other
          </div>
        )}
      </td>
    </tr>
  );
}

/**
 * "Pro · Standard · Plastic · H5" — a palette color's kind of domino, in the
 * inventory's display names where the app knows the value.
 */
function describePaletteColorKind(paletteEntry: BuildModelJsonPaletteEntry): string {
  const formFactor = (FORM_FACTOR_IDS as readonly string[]).includes(paletteEntry.formFactor)
    ? formFactorLabel(paletteEntry.formFactor as FormFactorId)
    : paletteEntry.formFactor;
  return [
    formFactor,
    labelOrWrittenValue(FINISH_LABELS, paletteEntry.finish),
    labelOrWrittenValue(MATERIAL_LABELS, paletteEntry.material),
    labelOrWrittenValue(BRAND_LABELS, paletteEntry.brand),
  ].join(" · ");
}

/** A value's display name if the app knows it, otherwise the value as the file wrote it. */
function labelOrWrittenValue(labels: Record<string, string>, writtenValue: string): string {
  return labels[writtenValue] ?? writtenValue;
}
