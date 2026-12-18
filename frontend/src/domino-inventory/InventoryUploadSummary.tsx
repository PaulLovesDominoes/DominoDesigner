import { listInWords } from "../utils/listInWords";
import type { InventoryImport, InventoryImportProblem } from "./inventoryCsv";
import { ownedInventoryEntries } from "./object-model";
import styles from "./InventoryUploadSummary.module.css";

/** How many problems of one kind to name before summarising the rest. */
const MAX_LISTED_PROBLEMS = 8;

interface Props {
  fileName: string;
  /** How many colors the user owns now, before the upload replaces them. */
  existingOwnedCount: number;
  upload: InventoryImport;
}

/**
 * The question an inventory upload asks before replacing anything: what the
 * upload is about to do, in as many words as it takes. Shown as the message of
 * the upload's ConfirmDialog.
 *
 * The id sentence is the one that matters and is why this is spelled out at all:
 * a color keeping its id keeps every domino already painted with it. Every
 * color moving between My Dominoes and Other Dominoes is named, so nothing
 * moves without the user seeing it.
 */
export default function InventoryUploadSummary({ fileName, existingOwnedCount, upload }: Props) {
  // The file's colors, leaving out the Other Dominoes the upload keeps.
  const arrivingCount = ownedInventoryEntries(upload.entries).length;
  const movedCount = upload.movedToOtherEntries.length;
  const restoredCount = upload.restoredFromOtherEntries.length;
  const defaultedCount = upload.defaultedColorCount;

  return (
    <div className={styles.summary}>
      <p className={styles.question}>{uploadQuestion(fileName, existingOwnedCount, arrivingCount)}</p>
      <p>
        This process will match uploaded rows to your existing dominoes as best it can, so your builds
        will continue to display properly.
      </p>

      {/* Right under the question, because it says how far to trust everything
          below it. The colors that found no match are named by the Other
          Dominoes line further down, so they aren't listed twice. */}
      {upload.matchedWithoutIds && (
        <p>
          The uploaded file has no usable id or GDCID column, so its colors were matched to the
          existing inventory by name and color value only. This may cause build colors to be left
          unmatched and moved to “Other Dominoes”. To ensure correct matching, we recommend first
          downloading your current domino inventory and copying the id and GDCID values into your
          spreadsheet inventory before upload.
        </p>
      )}

      {upload.preservedCount > 0 ? (
        <p>
          {count(upload.preservedCount, "color keeps", "colors keep")} an existing ID, so dominoes
          already painted with {upload.preservedCount === 1 ? "it" : "them"} are unaffected.
          {upload.newCount > 0 && ` ${count(upload.newCount, "color is", "colors are")} new.`}
        </p>
      ) : (
        <p>No color in that file matches one you have now.</p>
      )}

      {movedCount > 0 && (
        <p>
          {count(movedCount, "color", "colors")} in your inventory {movedCount === 1 ? "isn't" : "aren't"}{" "}
          in this file; {movedCount === 1 ? "it" : "they"} will move to Other Dominoes:{" "}
          {quotedNames(upload.movedToOtherEntries)}.
        </p>
      )}
      {restoredCount > 0 && (
        <p>
          {count(restoredCount, "color", "colors")} in this file {restoredCount === 1 ? "comes" : "come"}{" "}
          back from Other Dominoes: {quotedNames(upload.restoredFromOtherEntries)}.
        </p>
      )}

      {/* Said as one figure rather than a line per row, because a file of names
          and counts with no colors at all is an ordinary thing to upload — the
          whole point of allowing it — and a hundred identical notes would bury
          everything else in this dialog. */}
      {defaultedCount > 0 && (
        <p>
          {count(defaultedCount, "color has", "colors have")} no color value and{" "}
          {defaultedCount === 1 ? "is" : "are"} assigned to a default gray color; pick{" "}
          {defaultedCount === 1 ? "its" : "each one's"} color in the table.
        </p>
      )}

      <ProblemList problems={upload.skipped} singular="row was skipped" plural="rows were skipped" />
      <ProblemList problems={upload.repairs} singular="value was adjusted" plural="values were adjusted" />

      <p>
        <em>This cannot be undone.</em>
      </p>
    </div>
  );
}

/**
 * The question in plain text. Also the dialog's spoken name: screen readers
 * announce a dialog by a text name, and the rest of this summary isn't one.
 */
export function uploadQuestion(fileName: string, existingOwnedCount: number, arrivingCount: number): string {
  return (
    `Replace ${count(existingOwnedCount, "inventory entry", "inventory entries")} with ` +
    `${count(arrivingCount, "color", "colors")} from ${fileName}?`
  );
}

/** A heading and a bulleted list of the problems under it, or nothing when there were none. */
function ProblemList({
  problems,
  singular,
  plural,
}: {
  problems: readonly InventoryImportProblem[];
  singular: string;
  plural: string;
}) {
  if (problems.length === 0) return null;
  const remainingCount = problems.length - MAX_LISTED_PROBLEMS;
  return (
    <div>
      <p>{count(problems.length, singular, plural)}:</p>
      <ul className={styles.problems}>
        {/* One bullet per problem, up to the limit; the rest are only counted. */}
        {problems.slice(0, MAX_LISTED_PROBLEMS).map((problem, listIndex) => (
          <li key={listIndex}>
            Row {problem.row}: {problem.message}
          </li>
        ))}
        {remainingCount > 0 && <li>…and {remainingCount} more</li>}
      </ul>
    </div>
  );
}

/** Color names in quotes, as a list in words that names at most the first few. */
function quotedNames(entries: readonly { colorName: string }[]): string {
  return listInWords(
    entries.map((entry) => `“${entry.colorName}”`),
    MAX_LISTED_PROBLEMS,
  );
}

const count = (n: number, singular: string, plural: string): string =>
  `${n} ${n === 1 ? singular : plural}`;
