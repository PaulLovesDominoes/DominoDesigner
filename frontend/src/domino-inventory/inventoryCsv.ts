import { parseHexColor } from "../utils/color";
import { csvRow, LINE_END, parseCsv, UTF8_BOM } from "../utils/csv";
import {
  DEFAULT_FORM_FACTOR_ID,
  FORM_FACTOR_IDS,
  type FormFactorId,
} from "../form-factors/registry";
import { colorsAreClose } from "./closeColors";
import { generateInventoryShortcut } from "./shortcuts";
import {
  BRAND_OPTIONS,
  FINISH_OPTIONS,
  MATERIAL_OPTIONS,
  MAX_COLOR_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_SHORTCUT_LENGTH,
  NEW_ENTRY_COLOR,
  brandLabel,
  finishLabel,
  formFactorLabel,
  isAlteredDefaultColor,
  materialLabel,
  newGdcid,
  nextInventoryNumberFor,
  normalizeGdcid,
  movedToOtherDominoes,
  otherDominoesEntries,
  ownedInventoryEntries,
  type InventoryBrand,
  type InventoryEntry,
  type InventoryFinish,
  type InventoryMaterial,
} from "./object-model";

/**
 * The inventory as a spreadsheet, both directions.
 *
 * A builder owns a particular set of dominoes, and a list of a few hundred
 * colours wants to be edited in a spreadsheet rather than a row at a time in the
 * app. So the inventory can be written out and read back in, and the two halves
 * share one column table here — which is what makes a downloaded file always
 * re-import cleanly.
 *
 * Pure and store-free: entries in, entries out. Nothing here reads or writes the
 * app store, so the whole translation can be worked out and shown to the user
 * before anything is replaced.
 */

// ---- Columns ----

/** Every field an uploaded row can set, in the order the file is written. */
type InventoryCsvField =
  | "id"
  | "gdcid"
  | "available"
  | "colorName"
  | "color"
  | "formFactor"
  | "material"
  | "finish"
  | "brand"
  | "shortcut"
  | "notes";

interface ColumnSpec {
  field: InventoryCsvField;
  /** What this column is called in a file this app writes. */
  header: string;
  /**
   * Every spelling accepted on the way in, already normalized. The written
   * `header` is normalized and accepted too, so it need not be repeated.
   */
  aliases: string[];
  required: boolean;
}

/**
 * Headers are matched with their case, spaces, underscores and hyphens removed,
 * so "Color Name", "color_name" and "COLOR-NAME" are one column and each alias
 * only has to be listed once in its collapsed form.
 */
function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[\s_-]+/g, "");
}

const COLUMNS: ColumnSpec[] = [
  // Written first so a re-imported file keeps its ids without the user having
  // to know the column exists; optional, because a file typed from scratch has
  // no ids to give (see matchExistingEntries).
  { field: "id", header: "id", aliases: [], required: false },
  // Optional for the same reason; a row without one is given a new GDCID (see
  // resolveGdcids).
  { field: "gdcid", header: "gdcid", aliases: ["globaldominocolorid"], required: false },
  // There is no "active" column any more: which colours are active is each
  // build's own choice, not the inventory's. A file written before that still
  // has one, and loads quietly, because a column not listed here is ignored.
  { field: "available", header: "available", aliases: ["count"], required: true },
  { field: "colorName", header: "color name", aliases: ["name"], required: true },
  // Optional, and often genuinely absent: plenty of builders keep a list of
  // names and counts and have never written a hex value down. Such a row keeps
  // the colour of the existing one it matches, or as a new colour comes in as
  // DEFAULT_UPLOAD_COLOR, to be set with the app's own colour picker and
  // exported later. (Every optional column is like this: see fillFromInventoryRow.)
  { field: "color", header: "color", aliases: ["colorvalue", "rgbcolor", "rgb", "hex"], required: false },
  // Optional, so every file written before sizes existed still loads — its
  // matched rows keep their sizes, and its new colours come in as the default
  // form factor.
  { field: "formFactor", header: "size", aliases: ["formfactor"], required: false },
  { field: "material", header: "material", aliases: [], required: false },
  { field: "finish", header: "finish", aliases: [], required: false },
  { field: "brand", header: "brand", aliases: ["manufacturer","man","mfg"], required: false },
  { field: "shortcut", header: "shortcut", aliases: [], required: false },
  { field: "notes", header: "notes", aliases: [], required: false },
];

// Defaults for a blank cell in the optional columns, from the upload spec. They
// differ from what the New button gives a hand-added row (which copies whatever
// is most common already) because an uploaded file has no such context to read.
const DEFAULT_FORM_FACTOR: FormFactorId = DEFAULT_FORM_FACTOR_ID;
const DEFAULT_MATERIAL: InventoryMaterial = "dd:plastic";
const DEFAULT_FINISH: InventoryFinish = "dd:standard";
const DEFAULT_BRAND: InventoryBrand = "dd:other";

// What a value matching nothing becomes. Material, finish and brand each have an
// "Other", which lets a builder's own vocabulary ("Bakelite", "Satin") come
// through as data rather than costing them the whole row. Size has no "Other",
// since a domino of unknown measurements cannot be laid out, so an unknown size
// falls back to the default and says so.
const UNKNOWN_FORM_FACTOR: FormFactorId = DEFAULT_FORM_FACTOR_ID;
const UNKNOWN_MATERIAL: InventoryMaterial = "dd:other";
const UNKNOWN_FINISH: InventoryFinish = "dd:other";
const UNKNOWN_BRAND: InventoryBrand = "dd:other";

/**
 * What a colour with no usable value becomes.
 *
 * Deliberately the *same* placeholder the New button gives a hand-added row,
 * rather than a second one of this module's own: a row that arrived without a
 * colour and a row created without one are in the same state — named, counted,
 * and waiting for someone to pick a colour — so they should look alike in the
 * table.
 */
const DEFAULT_UPLOAD_COLOR = NEW_ENTRY_COLOR;
/** How to refer to DEFAULT_UPLOAD_COLOR in a message, where a hex means little. */
const DEFAULT_UPLOAD_COLOR_AS_REPORTED = "default gray";

// A file may hold longer text than the table would have let anyone type, so it
// is cut to the same MAX_*_LENGTH limits (object-model.ts) and reported.

// ---- Writing ----

/**
 * The inventory as CSV text, including each entry's inventory number in the
 * id column, so that re-uploading the file keeps every colour attached to the
 * dominoes already painted with it.
 *
 * `entries` is written in the order given — the screen passes the order the
 * table is currently sorted in, so the file matches what the user is looking at.
 * Other Dominoes are left out: the file lists the dominoes the user owns.
 *
 * Size, material, finish and brand are written as their display names ("Pro",
 * "Plastic") rather than the `dd:` ids the app stores, since this file is for
 * people to read and edit. Reading accepts either.
 */
export function encodeInventoryCsv(entries: readonly InventoryEntry[]): string {
  const lines = [csvRow(COLUMNS.map((column) => column.header))];
  for (const entry of ownedInventoryEntries(entries)) {
    lines.push(
      csvRow(
        COLUMNS.map((column) => {
          switch (column.field) {
            case "id":
              // A bare number. Files written by earlier versions say "INV-7";
              // reading accepts both (parseExplicitId).
              return String(entry.inventoryNumber);
            case "available":
              return String(entry.available);
            case "formFactor":
              return formFactorLabel(entry.formFactor);
            case "material":
              return materialLabel(entry.material);
            case "finish":
              return finishLabel(entry.finish);
            case "brand":
              return brandLabel(entry.brand);
            default:
              return entry[column.field];
          }
        }),
      ),
    );
  }
  return UTF8_BOM + lines.join(LINE_END) + LINE_END;
}

// ---- Reading ----

/** One thing that went wrong, named by the row it went wrong in. */
export interface InventoryImportProblem {
  /**
   * Which row of the file, counting the header as row 1 — the numbering a
   * spreadsheet shows down its left-hand side.
   */
  row: number;
  message: string;
}

export interface InventoryImport {
  /**
   * The inventory to replace the current one with: the file's colours, then
   * every colour it leaves out, in Other Dominoes. Empty if `fatal` is set.
   */
  entries: InventoryEntry[];
  /**
   * Colours the user owned that the file leaves out, which move to Other
   * Dominoes rather than being deleted. Colours already there that stay there
   * aren't listed: that is not news.
   */
  movedToOtherEntries: InventoryEntry[];
  /**
   * Colours in Other Dominoes that a row of the file matches, which come back
   * into My Dominoes under their numbers. Listed in the upload's confirm, so
   * nothing leaves Other Dominoes without the user being told.
   */
  restoredFromOtherEntries: InventoryEntry[];
  /** What the store's inventory number counter must become. See assignInventoryNumbers. */
  nextInventoryNumber: number;
  /** Colours that came away holding an id an existing entry already had. */
  preservedCount: number;
  /** Colours that were given a freshly minted id. */
  newCount: number;
  /**
   * New entries or rows that arrived with no usable colour value and so came in as
   * DEFAULT_UPLOAD_COLOR. Worth telling the user as one figure,
   * since a whole inventory of names and counts is a perfectly normal thing to
   * upload and the result would otherwise look broken. A row matched to an
   * existing colour keeps that colour's value instead, so it isn't counted.
   */
  defaultedColorCount: number;
  /**
   * True when the file gave nothing to match rows by but names and colour
   * values — no id, and no GDCID this upload kept — while there was an
   * inventory to match against. The dialog warns about it, since a colour
   * renamed in a spreadsheet can then be matched to the wrong colour or none.
   */
  matchedWithoutIds: boolean;
  /** Rows that could not be used at all, and were left out. */
  skipped: InventoryImportProblem[];
  /** Values that were not usable as written and were adjusted to something that is. */
  repairs: InventoryImportProblem[];
  /** Set when the file could not be read as an inventory at all. */
  fatal?: string;
}

/**
 * The fields of a colour that a CSV row may leave out. A row matched to an
 * existing colour takes that colour's value for each one it leaves out; a new
 * colour takes the upload's default.
 */
interface RowFields {
  color: string;
  available: number;
  formFactor: FormFactorId;
  material: InventoryMaterial;
  finish: InventoryFinish;
  brand: InventoryBrand;
  notes: string;
}

/**
 * A value written in the file that couldn't be used. Its message is finished
 * only once the row is matched or not, because that decides what stood in for
 * it: the existing colour's value, or the upload's default.
 */
interface UnusableValue {
  /** What was wrong with it, e.g. `size "Mega" is not known`. */
  problem: string;
  /** What a new colour got instead, as a message names it, e.g. "Pro". */
  replacementForNewColor: string;
}

/** One cell of a CSV row, read. */
interface CellReading<T> {
  /** The cell's value, when it held a usable one. */
  given?: T;
  /** What a new colour gets: the given value, or else the upload's default. */
  forNewColor: T;
  /** Set when something was written that couldn't be used. */
  unusable?: UnusableValue;
}

/** A CSV row that survived parsing, before it is matched and its ids and shortcut are settled. */
interface ParsedRow {
  row: number;
  colorName: string;
  /**
   * Only the fields this CSV row gave: a cell left blank, a column missing from
   * the file, and a value that couldn't be used are all absent here.
   */
  given: Partial<RowFields>;
  /** Every field as a new colour would have it, defaults filled in. */
  forNewColor: RowFields;
  unusableValues: UnusableValue[];
  /** Uppercased and cut to length; "" means none was written. */
  writtenShortcut: string;
  /** The number out of the id column ("7", or "INV-7" in an older file), if it held one. */
  explicitInventoryNumber?: number;
  /** The row's GDCID in its standard form, if it held a usable one. */
  gdcid?: string;
  /**
   * What the GDCID column held, if it wasn't a GDCID at all. Reported once the
   * row's GDCID is settled, since only then is it known what was used instead.
   */
  unusableGdcid?: string;
}

/**
 * Reads an uploaded file into the inventory it describes.
 *
 * Nothing is applied here — the caller shows what came back and only replaces
 * the inventory once the user agrees, which is why the problems are returned
 * rather than thrown or logged. A row that cannot be used is left out of
 * `entries` and named in `skipped`; a single value that cannot be used as
 * written is adjusted and named in `repairs`.
 *
 * `existingEntries` is the inventory being replaced, Other Dominoes included,
 * read to work out which ids carry over. `nextInventoryNumber` is the store's
 * counter as it stands, and new numbers are issued from no lower than it — not
 * from the highest number among `existingEntries`, which misses a colour deleted
 * since that may still be painted on dominoes (see the slice's counter).
 *
 * An upload never deletes a colour: one the file leaves out moves to Other
 * Dominoes, where only its trash can removes it.
 */
export function parseInventoryCsv(
  text: string,
  existingEntries: readonly InventoryEntry[],
  nextInventoryNumber: number,
): InventoryImport {
  const empty = (fatal: string): InventoryImport => ({
    entries: [],
    movedToOtherEntries: [],
    restoredFromOtherEntries: [],
    nextInventoryNumber,
    preservedCount: 0,
    newCount: 0,
    defaultedColorCount: 0,
    matchedWithoutIds: false,
    skipped: [],
    repairs: [],
    fatal,
  });

  const rows = parseCsv(text);
  const isBlank = (cells: string[]) => cells.every((cell) => cell.trim() === "");

  // Blank rows are allowed anywhere, including above the header.
  const headerIndex = rows.findIndex((cells) => !isBlank(cells));
  if (headerIndex === -1) return empty("That file is empty.");

  const skipped: InventoryImportProblem[] = [];
  const repairs: InventoryImportProblem[] = [];

  // ---- Header ----
  const columnIndex = new Map<InventoryCsvField, number>();
  rows[headerIndex].forEach((rawHeader, index) => {
    const normalized = normalizeHeader(rawHeader);
    // A blank header means a blank column: its cells are simply never read.
    if (normalized === "") return;
    const spec = COLUMNS.find(
      (column) =>
        normalizeHeader(column.header) === normalized || column.aliases.includes(normalized),
    );
    // A column this app knows nothing about is left alone rather than complained
    // about — a builder's own spreadsheet may well carry columns of their own.
    if (!spec) return;
    if (columnIndex.has(spec.field)) {
      repairs.push({
        row: headerIndex + 1,
        message: `two columns mean "${spec.header}" — the first was used`,
      });
      return;
    }
    columnIndex.set(spec.field, index);
  });

  const missing = COLUMNS.filter((column) => column.required && !columnIndex.has(column.field));
  if (missing.length > 0) {
    const names = missing.map((column) => `"${column.header}"`).join(", ");
    return empty(
      `That file has no ${names} column, so there is nothing to build an inventory from.`,
    );
  }

  // ---- Rows ----
  const parsedRows: ParsedRow[] = [];
  for (let index = headerIndex + 1; index < rows.length; index++) {
    const cells = rows[index];
    // A blank row is skipped without a word — spreadsheets produce them freely.
    if (isBlank(cells)) continue;

    const row = index + 1;
    const cellFor = (field: InventoryCsvField): string => {
      const at = columnIndex.get(field);
      return at === undefined ? "" : (cells[at] ?? "");
    };
    const repair = (message: string) => repairs.push({ row, message });

    // A colour name is what makes a row a row, so a blank one is the one thing
    // that costs it its place.
    let colorName = cellFor("colorName").trim();
    if (colorName === "") {
      skipped.push({ row, message: "no color name" });
      continue;
    }
    if (colorName.length > MAX_COLOR_NAME_LENGTH) {
      colorName = colorName.slice(0, MAX_COLOR_NAME_LENGTH);
      repair(`color name was too long, shortened to "${colorName}"`);
    }

    // Kept as written where it can be; a value the field cannot hold is
    // stripped down rather than refused, since a shortcut is only a
    // convenience and losing the whole row over one would be out of proportion.
    let writtenShortcut = cellFor("shortcut").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (writtenShortcut.length > MAX_SHORTCUT_LENGTH) {
      writtenShortcut = writtenShortcut.slice(0, MAX_SHORTCUT_LENGTH);
    }

    // Each optional cell, read as given or not given. A cell not given is filled
    // in once the row is matched or not: from the existing colour, or with the
    // upload's default.
    const { given, forNewColor, unusableValues } = splitCellReadings({
      color: readColorCell(cellFor("color")),
      available: readAvailableCell(cellFor("available")),
      formFactor: readOptionCell(cellFor("formFactor"), {
        options: FORM_FACTOR_IDS,
        labelOf: formFactorLabel,
        blank: DEFAULT_FORM_FACTOR,
        unknown: UNKNOWN_FORM_FACTOR,
        fieldLabel: "size",
      }),
      material: readOptionCell(cellFor("material"), {
        options: MATERIAL_OPTIONS,
        labelOf: materialLabel,
        blank: DEFAULT_MATERIAL,
        unknown: UNKNOWN_MATERIAL,
        fieldLabel: "material",
      }),
      finish: readOptionCell(cellFor("finish"), {
        options: FINISH_OPTIONS,
        labelOf: finishLabel,
        blank: DEFAULT_FINISH,
        unknown: UNKNOWN_FINISH,
        fieldLabel: "finish",
      }),
      brand: readOptionCell(cellFor("brand"), {
        options: BRAND_OPTIONS,
        labelOf: brandLabel,
        blank: DEFAULT_BRAND,
        unknown: UNKNOWN_BRAND,
        fieldLabel: "brand",
      }),
      notes: readNotesCell(cellFor("notes"), repair),
    });

    parsedRows.push({
      row,
      colorName,
      given,
      forNewColor,
      unusableValues,
      writtenShortcut,
      explicitInventoryNumber: parseExplicitId(cellFor("id"), repair),
      ...readGdcidCell(cellFor("gdcid")),
    });
  }

  if (parsedRows.length === 0) {
    return {
      ...empty("None of the rows in that file have a color name."),
      skipped,
      repairs,
    };
  }

  // Owned colours before Other Dominoes, so that where a row could match
  // either, the colour the user owns wins (every pass gives an old entry to the
  // first row that claims it).
  const existingOwnedFirst = [...ownedInventoryEntries(existingEntries), ...otherDominoesEntries(existingEntries)];
  // The existing colour each CSV row matched, or undefined for a new colour.
  const matchedEntries = matchExistingEntries(parsedRows, existingOwnedFirst, repairs);

  // Every field of each CSV row: a matched row fills what it left out from the
  // colour it matched, and a new colour from the upload's defaults.
  const rowFields = parsedRows.map((parsed, index) => {
    const matchedEntry = matchedEntries[index];
    return matchedEntry ? fillFromInventoryRow(parsed, matchedEntry) : parsed.forNewColor;
  });

  // A value that couldn't be used is reported now that it is known what stood
  // in for it.
  parsedRows.forEach((parsed, index) => {
    for (const unusableValue of parsed.unusableValues) {
      repairs.push({
        row: parsed.row,
        message: matchedEntries[index]
          ? `${unusableValue.problem}, kept the existing value`
          : `${unusableValue.problem}, used ${unusableValue.replacementForNewColor}`,
      });
    }
  });

  const inventoryNumbers = assignInventoryNumbers(matchedEntries, nextInventoryNumber);
  const shortcuts = resolveShortcuts(parsedRows, matchedEntries, repairs);
  const { gdcids, anyWrittenGdcidKept } = resolveGdcids(parsedRows, matchedEntries, rowFields, repairs);

  // Each CSV row becomes a colour the user owns — a row matching a colour in
  // Other Dominoes brings it back under its number.
  const arrivingEntries = parsedRows.map((parsed, index) => {
    const fields = rowFields[index];
    return {
      inventoryNumber: inventoryNumbers[index],
      gdcid: gdcids[index],
      colorName: parsed.colorName,
      color: fields.color,
      formFactor: fields.formFactor,
      material: fields.material,
      finish: fields.finish,
      brand: fields.brand,
      available: fields.available,
      shortcut: shortcuts[index],
      notes: fields.notes,
    } satisfies InventoryEntry;
  });
  const preservedCount = matchedEntries.filter((matchedEntry) => matchedEntry !== undefined).length;

  // Each existing colour: one a row claimed is noted if it is coming back from
  // Other Dominoes; one the file leaves out is kept in Other Dominoes, noted if
  // it is only now moving there.
  const claimedInventoryNumbers = new Set(inventoryNumbers);
  const otherDominoesKept: InventoryEntry[] = [];
  const movedToOtherEntries: InventoryEntry[] = [];
  const restoredFromOtherEntries: InventoryEntry[] = [];
  for (const existingEntry of existingEntries) {
    if (claimedInventoryNumbers.has(existingEntry.inventoryNumber)) {
      if (existingEntry.inOtherDominoes) restoredFromOtherEntries.push(existingEntry);
      continue;
    }
    if (!existingEntry.inOtherDominoes) movedToOtherEntries.push(existingEntry);
    otherDominoesKept.push(movedToOtherDominoes(existingEntry));
  }
  const entries = [...arrivingEntries, ...otherDominoesKept];

  return {
    entries,
    movedToOtherEntries,
    restoredFromOtherEntries,
    // Never lower than the counter was, and past every number arriving. A colour
    // dropped by this upload, or deleted before it, may still be referenced by
    // dominoes on the build plane and by dominoes/colorMemory.ts, so its number
    // must never be handed to a different colour later.
    nextInventoryNumber: Math.max(nextInventoryNumber, nextInventoryNumberFor(entries)),
    preservedCount,
    newCount: arrivingEntries.length - preservedCount,
    // New colours with no usable colour value; a matched one kept its colour.
    defaultedColorCount: parsedRows.filter(
      (parsed, index) => matchedEntries[index] === undefined && parsed.given.color === undefined,
    ).length,
    matchedWithoutIds:
      existingEntries.length > 0 &&
      !parsedRows.some((parsed) => parsed.explicitInventoryNumber !== undefined) &&
      !anyWrittenGdcidKept,
    skipped,
    // In row order, so the dialog reads down the file: the problems found while
    // reading a row and those found while matching it arrive at different times.
    repairs: [...repairs].sort((first, second) => first.row - second.row),
  };
}

// ---- Id mapping ----

/**
 * Which existing colour each CSV row matches, one per row of `parsedRows`, or
 * undefined for a row that is a new colour.
 *
 * A domino's colour is a live reference to an entry's inventoryNumber rather than a
 * copy of its RGB (see CLAUDE.md's "Domino data"), so an upload that minted
 * fresh numbers throughout would silently blank every painted domino. Carrying
 * the old numbers onto the rows that plainly mean the same colour is what keeps
 * a build intact across an edit made in a spreadsheet.
 *
 * The rules run as passes over the whole file rather than row by row, which is
 * what stops two rows claiming one existing colour: it is spoken for the moment
 * anything takes it, and a later row that wanted it falls through to the pass
 * below.
 *
 *   1. a row that states an id takes that colour, if the colour agrees with
 *      the row (idAgreement);
 *   2. then a row carrying an existing colour's GDCID takes that colour — the
 *      GDCID is the colour's identity, so this holds even when the id column
 *      was dropped or the name and colour have both been edited;
 *   3. then a row matching an existing colour's name takes that colour;
 *   4. then a row matching an existing colour's exact RGB takes that colour;
 *   5. anything left is a new colour.
 *
 * **Every pass keeps to the size rule (sizeRuleAllows)**, so an inventory
 * number never moves to another size: every field painted with it is of the
 * size it was painted in.
 *
 * `existingEntries` lists the colours the user owns before Other Dominoes, so
 * that where a row could take either, it takes the one the user owns.
 */
function matchExistingEntries(
  parsedRows: readonly ParsedRow[],
  existingEntries: readonly InventoryEntry[],
  repairs: InventoryImportProblem[],
): (InventoryEntry | undefined)[] {
  const matchedEntries: (InventoryEntry | undefined)[] = parsedRows.map(() => undefined);
  const claimedInventoryNumbers = new Set<number>();

  const claim = (rowIndex: number, existingEntry: InventoryEntry) => {
    matchedEntries[rowIndex] = existingEntry;
    claimedInventoryNumbers.add(existingEntry.inventoryNumber);
  };

  // Pass 1 — ids stated in the file, each taken only if the colour it names
  // agrees with the row. Trusting any id would let a typo, a reordered
  // spreadsheet, or an id of a colour long since removed hand that number — and
  // every domino painted with it — to a different colour. A row whose id isn't
  // taken goes on to the passes below, as if it had stated none.
  const existingByInventoryNumber = new Map(existingEntries.map((entry) => [entry.inventoryNumber, entry]));
  parsedRows.forEach((parsed, rowIndex) => {
    const statedNumber = parsed.explicitInventoryNumber;
    if (statedNumber === undefined) return;
    const existingEntry = existingByInventoryNumber.get(statedNumber);
    if (!existingEntry) {
      repairs.push({
        row: parsed.row,
        message: `id ${statedNumber} is not a color in your inventory, so the row was matched by its other values instead`,
      });
      return;
    }
    const agreement = idAgreement(parsed, existingEntry);
    if (agreement === "differentSize") {
      repairs.push({
        row: parsed.row,
        message:
          `id ${statedNumber} is a ${formFactorLabel(existingEntry.formFactor)} color (“${existingEntry.colorName}”) ` +
          `and this row is ${formFactorLabel(parsed.given.formFactor!)}, so the row was matched by its other values instead`,
      });
      return;
    }
    if (agreement === "differentColor") {
      repairs.push({
        row: parsed.row,
        message: `id ${statedNumber} belongs to a different color (“${existingEntry.colorName}”), so the row was matched by its other values instead`,
      });
      return;
    }
    if (claimedInventoryNumbers.has(statedNumber)) return; // two rows named it; first wins
    claim(rowIndex, existingEntry);
  });

  // Passes 2 to 4 look a row's GDCID, name or RGB up in an index of the
  // existing colours. Each index lists *every* existing colour with that value,
  // in `existingEntries`' order, so that when the first is taken or of another
  // size, the row can still take the next — Red Pro and Red Mini each keep
  // their own number. Names are compared without case or surrounding space,
  // since a spreadsheet round trip is where both differences come from.
  const indexExistingEntries = (keyOf: (entry: InventoryEntry) => string) => {
    const index = new Map<string, InventoryEntry[]>();
    // File each existing colour under its key, keeping their order.
    for (const existingEntry of existingEntries) {
      const key = keyOf(existingEntry);
      const entriesWithKey = index.get(key);
      if (entriesWithKey) entriesWithKey.push(existingEntry);
      else index.set(key, [existingEntry]);
    }
    return index;
  };
  const existingByGdcid = indexExistingEntries((entry) => entry.gdcid);
  const existingByName = indexExistingEntries((entry) => comparableName(entry.colorName));
  const existingByColor = indexExistingEntries((entry) => entry.color);

  /**
   * One pass: each row not yet matched takes the first existing colour under
   * its key that is unclaimed, allowed by the size rule, and accepted by the
   * pass's own extra test, if it has one. A row whose key is undefined sits
   * the pass out.
   */
  const matchPass = (
    keyOfRow: (parsed: ParsedRow) => string | undefined,
    existingByKey: Map<string, InventoryEntry[]>,
    acceptsEntry: (parsed: ParsedRow, existingEntry: InventoryEntry) => boolean = () => true,
  ) => {
    parsedRows.forEach((parsed, rowIndex) => {
      if (matchedEntries[rowIndex] !== undefined) return;
      const key = keyOfRow(parsed);
      if (key === undefined) return;
      const candidate = (existingByKey.get(key) ?? []).find(
        (existingEntry) =>
          !claimedInventoryNumbers.has(existingEntry.inventoryNumber) &&
          sizeRuleAllows(parsed, existingEntry) &&
          acceptsEntry(parsed, existingEntry),
      );
      if (candidate) claim(rowIndex, candidate);
    });
  };

  // Pass 2 — the GDCID. Not on a default colour's GDCID when this row, filled
  // in from that colour, would no longer be that default (isAlteredDefaultColor):
  // the upload is about to throw that GDCID away (resolveGdcids), so it says
  // nothing about which colour the row is. Such a row is matched by name or RGB.
  matchPass(
    (parsed) => parsed.gdcid,
    existingByGdcid,
    (parsed, existingEntry) =>
      !isAlteredDefaultColor({ ...fillFromInventoryRow(parsed, existingEntry), gdcid: existingEntry.gdcid }),
  );
  // Pass 3 — the name.
  matchPass((parsed) => comparableName(parsed.colorName), existingByName);
  // Pass 4 — the exact RGB. A row that gave no colour sits this one out: the
  // grey a new colour would get is a placeholder, not a claim about the colour,
  // and every colourless row would otherwise queue up for whichever existing
  // colour happens to be that shade.
  matchPass((parsed) => parsed.given.color, existingByColor);

  return matchedEntries;
}

/**
 * The size rule every matching pass keeps to: a row may take an existing
 * colour only if it gave no size, or gave that colour's size. A row giving no
 * size takes the colour's size (fillFromInventoryRow), so the number still
 * can't change size.
 */
function sizeRuleAllows(parsed: ParsedRow, existingEntry: InventoryEntry): boolean {
  return parsed.given.formFactor === undefined || parsed.given.formFactor === existingEntry.formFactor;
}

/** A colour name as matching compares it: without case or surrounding space. */
function comparableName(colorName: string): string {
  return colorName.trim().toLowerCase();
}

/**
 * Whether a row stating an id plainly means the colour that id belongs to:
 * allowed by the size rule, and with the same GDCID when the row has one — or,
 * without one, the same name or a near colour (colorsAreClose). Requiring only
 * one of name and colour lets a spreadsheet rename a colour or adjust its shade
 * and still keep it; changing both at once makes it a different colour, and an
 * id alone isn't trusted to say otherwise.
 */
function idAgreement(
  parsed: ParsedRow,
  existingEntry: InventoryEntry,
): "agrees" | "differentSize" | "differentColor" {
  if (!sizeRuleAllows(parsed, existingEntry)) return "differentSize";
  if (parsed.gdcid !== undefined) {
    return parsed.gdcid === existingEntry.gdcid ? "agrees" : "differentColor";
  }
  const sameName = comparableName(parsed.colorName) === comparableName(existingEntry.colorName);
  const nearColor = parsed.given.color !== undefined && colorsAreClose(parsed.given.color, existingEntry.color);
  return sameName || nearColor ? "agrees" : "differentColor";
}

/**
 * Every field of a matched row: what the row gave, and the existing colour's
 * value for everything it left out. So a file holding only names and counts
 * changes only names and counts.
 */
function fillFromInventoryRow(parsed: ParsedRow, existingEntry: InventoryEntry): RowFields {
  const existingFields: RowFields = {
    color: existingEntry.color,
    available: existingEntry.available,
    formFactor: existingEntry.formFactor,
    material: existingEntry.material,
    finish: existingEntry.finish,
    brand: existingEntry.brand,
    notes: existingEntry.notes,
  };
  return { ...existingFields, ...parsed.given };
}

/**
 * Each row's inventory number: a matched row keeps its colour's, and a new
 * colour gets a fresh one — from no lower than the store's counter and above
 * every number kept here, for the reason parseInventoryCsv's
 * nextInventoryNumber gives.
 */
function assignInventoryNumbers(
  matchedEntries: readonly (InventoryEntry | undefined)[],
  nextInventoryNumber: number,
): number[] {
  const keptNumbers = matchedEntries.flatMap((matchedEntry) => (matchedEntry ? [matchedEntry.inventoryNumber] : []));
  let next = Math.max(nextInventoryNumber, ...keptNumbers.map((inventoryNumber) => inventoryNumber + 1));
  return matchedEntries.map((matchedEntry) => matchedEntry?.inventoryNumber ?? next++);
}

// ---- GDCIDs ----

/**
 * The GDCID each row comes away with, one per row of `parsedRows`, and whether
 * any GDCID written in the file was kept (which is what tells the dialog the
 * file had ids to match by).
 *
 * A row's GDCID is the one written in the file; else, for a matched row, its
 * existing colour's; else a new one. A GDCID is given up, and the change
 * reported, in two cases:
 *
 * - **It is a default colour's GDCID on a colour that isn't that default any
 *   more** (isAlteredDefaultColor), judged on the row's filled-in values. The
 *   row is now the builder's own colour, and must stop claiming to be one every
 *   builder shares.
 * - **Another row already has it.** GDCIDs must be unique within an inventory,
 *   or a design's colour would match two rows at once. Those written in the
 *   file are settled first, then those carried over from existing colours, so a
 *   GDCID the user wrote wins.
 *
 * A row without one is given a new GDCID without a word: every file written
 * before GDCIDs existed, and every one typed from scratch, is like that.
 */
function resolveGdcids(
  parsedRows: readonly ParsedRow[],
  matchedEntries: readonly (InventoryEntry | undefined)[],
  rowFields: readonly RowFields[],
  repairs: InventoryImportProblem[],
): { gdcids: string[]; anyWrittenGdcidKept: boolean } {
  const gdcids: (string | undefined)[] = parsedRows.map(() => undefined);
  // Every GDCID handed to a row so far, to catch another row repeating one.
  const gdcidsGivenSoFar = new Set<string>();
  // Why a GDCID written in the file couldn't be used, per row: the first
  // sentence of the message. The second, saying what was used instead, is
  // added at the end, once that is known.
  const givenUpReasons: (string | undefined)[] = parsedRows.map(() => undefined);
  // For a matched row that wrote no GDCID, the default colour's GDCID its
  // existing colour had and can't keep, per row. Reported at the end too, with
  // the new GDCID that replaced it.
  const lostDefaultGdcids: (string | undefined)[] = parsedRows.map(() => undefined);
  const isAlteredDefaultFor = (rowIndex: number, gdcid: string) =>
    isAlteredDefaultColor({ ...rowFields[rowIndex], gdcid });

  // First, the GDCIDs written in the file, in file order.
  parsedRows.forEach((parsed, rowIndex) => {
    // Something written that isn't a GDCID at all. The row goes on to be
    // treated as having none, so a matched colour keeps its own below.
    if (parsed.unusableGdcid !== undefined) {
      givenUpReasons[rowIndex] =
        `The identifier "${truncateForMessage(parsed.unusableGdcid)}" in this row couldn't be used, ` +
        `because a GDCID is GDC followed by letters and digits.`;
      return;
    }
    const writtenGdcid = parsed.gdcid;
    if (writtenGdcid === undefined) return;
    if (isAlteredDefaultFor(rowIndex, writtenGdcid)) {
      givenUpReasons[rowIndex] =
        `The identifier ${writtenGdcid} in this row couldn't be used, because it belongs to a default ` +
        `color this row no longer matches.`;
    } else if (gdcidsGivenSoFar.has(writtenGdcid)) {
      givenUpReasons[rowIndex] =
        `The identifier ${writtenGdcid} in this row couldn't be used, because an earlier row already uses it.`;
    } else {
      gdcids[rowIndex] = writtenGdcid;
      gdcidsGivenSoFar.add(writtenGdcid);
    }
  });
  const anyWrittenGdcidKept = gdcids.some((gdcid) => gdcid !== undefined);

  // Then each matched row still without one keeps its existing colour's,
  // unless that one is a default's this row no longer matches, or is taken.
  matchedEntries.forEach((matchedEntry, rowIndex) => {
    if (gdcids[rowIndex] !== undefined || !matchedEntry) return;
    const existingGdcid = matchedEntry.gdcid;
    if (isAlteredDefaultFor(rowIndex, existingGdcid)) {
      // Said only when the row wrote no GDCID of its own. One it wrote and
      // couldn't use is reported already, and that message says what replaced it.
      if (givenUpReasons[rowIndex] === undefined) lostDefaultGdcids[rowIndex] = existingGdcid;
    } else if (!gdcidsGivenSoFar.has(existingGdcid)) {
      gdcids[rowIndex] = existingGdcid;
      gdcidsGivenSoFar.add(existingGdcid);
    }
  });

  // Last, a new GDCID for every row still without one, and a word on each
  // GDCID that couldn't be used, now that what replaced it is known.
  const resolvedGdcids = parsedRows.map((parsed, rowIndex) => {
    const matchedEntry = matchedEntries[rowIndex];
    const keptExisting = gdcids[rowIndex] !== undefined && gdcids[rowIndex] === matchedEntry?.gdcid;
    const resolvedGdcid = gdcids[rowIndex] ?? newGdcid();
    // The inventory colour the row matched, named by id and name: "this row"
    // and "the colour it matched" are two different things, and a bare "it"
    // leaves the user guessing which one is meant.
    const matchedColor = matchedEntry
      ? `id ${matchedEntry.inventoryNumber} (“${matchedEntry.colorName}”)`
      : undefined;

    // A GDCID written in the file that couldn't be used: why, then what was
    // used instead.
    const givenUpReason = givenUpReasons[rowIndex];
    if (givenUpReason !== undefined) {
      let replacement: string;
      if (matchedColor && keptExisting) {
        replacement =
          `The inventory color this row matched, ${matchedColor}, already has its own identifier, ` +
          `${resolvedGdcid}, which was used instead.`;
      } else if (matchedColor) {
        replacement = `The inventory color this row matched, ${matchedColor}, was given a new identifier, ${resolvedGdcid}.`;
      } else {
        replacement = `This new color was given a new identifier, ${resolvedGdcid}.`;
      }
      repairs.push({ row: parsed.row, message: `${givenUpReason} ${replacement}` });
    }

    // A matched colour's own default GDCID that it can't keep.
    const lostDefaultGdcid = lostDefaultGdcids[rowIndex];
    if (lostDefaultGdcid !== undefined && matchedColor) {
      repairs.push({
        row: parsed.row,
        message:
          `The inventory color this row matched, ${matchedColor}, had the identifier ${lostDefaultGdcid}, ` +
          `which belongs to a default color this row no longer matches. It was given a new identifier, ` +
          `${resolvedGdcid}.`,
      });
    }
    return resolvedGdcid;
  });
  return { gdcids: resolvedGdcids, anyWrittenGdcidKept };
}

// ---- Shortcuts ----

/**
 * The shortcut each row comes away with, one per row of `parsedRows`.
 *
 * Claimed in three tiers, each in file order: the shortcuts written in the
 * file, then those a matched row carries over from its existing colour, then
 * made-up ones for the rest. So a shortcut the user wrote wins over one carried
 * over, and a made-up one can never take a name another row was about to use.
 * A duplicate is nudged aside rather than left alone: two colours sharing a
 * shortcut leaves the second unreachable from the keyboard, because a buffer
 * matching two entries never resolves to either.
 */
function resolveShortcuts(
  parsedRows: readonly ParsedRow[],
  matchedEntries: readonly (InventoryEntry | undefined)[],
  repairs: InventoryImportProblem[],
): string[] {
  const shortcuts: (string | undefined)[] = parsedRows.map(() => undefined);
  const taken = new Set<string>();

  /**
   * Gives a row `wanted` if it is free, or else a made-up one, saying so with
   * `describeWanted` naming what was wanted.
   */
  const claimShortcut = (rowIndex: number, wanted: string, describeWanted: string) => {
    if (!taken.has(wanted)) {
      shortcuts[rowIndex] = wanted;
      taken.add(wanted);
      return;
    }
    const replacement = generateInventoryShortcut(parsedRows[rowIndex].colorName, taken);
    repairs.push({
      row: parsedRows[rowIndex].row,
      message:
        replacement === ""
          ? `${describeWanted} is already used, and no free one was left`
          : `${describeWanted} is already used, changed to "${replacement}"`,
    });
    shortcuts[rowIndex] = replacement;
    if (replacement !== "") taken.add(replacement);
  };

  // Tier 1: written in the file.
  parsedRows.forEach((parsed, rowIndex) => {
    if (parsed.writtenShortcut === "") return;
    claimShortcut(rowIndex, parsed.writtenShortcut, `shortcut "${parsed.writtenShortcut}"`);
  });

  // Tier 2: carried over by a matched row that wrote none.
  matchedEntries.forEach((matchedEntry, rowIndex) => {
    const existingShortcut = matchedEntry?.shortcut ?? "";
    if (shortcuts[rowIndex] !== undefined || existingShortcut === "") return;
    claimShortcut(rowIndex, existingShortcut, `its existing shortcut "${existingShortcut}"`);
  });

  // Tier 3: made up for every row still without one.
  return parsedRows.map((parsed, rowIndex) => {
    const resolvedShortcut = shortcuts[rowIndex];
    if (resolvedShortcut !== undefined) return resolvedShortcut;
    const generated = generateInventoryShortcut(parsed.colorName, taken);
    if (generated !== "") taken.add(generated);
    return generated;
  });
}

// ---- Single values ----

/**
 * Turns one CSV row's cell readings into the row's three views of them: what
 * it gave, what a new colour would have, and the values it couldn't use.
 */
function splitCellReadings(readings: { [Field in keyof RowFields]: CellReading<RowFields[Field]> }): {
  given: Partial<RowFields>;
  forNewColor: RowFields;
  unusableValues: UnusableValue[];
} {
  // Filled field by field below; the casts let one loop write every field,
  // since TypeScript can't follow which field's type goes with which key.
  const given: Record<string, unknown> = {};
  const forNewColor: Record<string, unknown> = {};
  const unusableValues: UnusableValue[] = [];
  // For each field: its given value if any, its value for a new colour, and any problem.
  for (const [field, reading] of Object.entries(readings) as [string, CellReading<unknown>][]) {
    if (reading.given !== undefined) given[field] = reading.given;
    forNewColor[field] = reading.forNewColor;
    if (reading.unusable) unusableValues.push(reading.unusable);
  }
  return {
    given: given as Partial<RowFields>,
    forNewColor: forNewColor as unknown as RowFields,
    unusableValues,
  };
}

/**
 * A colour value. Never worth losing a row over: the name and the count are
 * the part that had to be typed by hand, and a colour can be picked in the app
 * afterwards. A blank one is not even worth a word — a whole column of them is
 * an ordinary way to keep an inventory — so those are counted and mentioned
 * once. Something written but unreadable is a typo, so it is named.
 */
function readColorCell(raw: string): CellReading<string> {
  const written = raw.trim();
  if (written === "") return { forNewColor: DEFAULT_UPLOAD_COLOR };
  const color = parseHexColor(written);
  if (color === null) {
    return {
      forNewColor: DEFAULT_UPLOAD_COLOR,
      unusable: {
        problem: `"${truncateForMessage(written)}" is not a color`,
        replacementForNewColor: DEFAULT_UPLOAD_COLOR_AS_REPORTED,
      },
    };
  }
  return { given: color, forNewColor: color };
}

/**
 * A stock count. Blank gives no count: a matched colour keeps its own, and a
 * new one has 0 without comment — an inventory row for a colour none of which
 * is on hand is a perfectly ordinary thing to write. A written 0 is a count.
 */
function readAvailableCell(raw: string): CellReading<number> {
  const cleaned = raw.trim().replace(/[\s,]/g, "");
  if (cleaned === "") return { forNewColor: 0 };
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) {
    return {
      forNewColor: 0,
      unusable: { problem: `available "${truncateForMessage(raw.trim())}" is not a count`, replacementForNewColor: "0" },
    };
  }
  return { given: Math.floor(value), forNewColor: Math.floor(value) };
}

/**
 * Notes. Blank gives none, so a matched colour keeps its own; there is no way
 * to clear a colour's notes from a file, which is the price of a partial file
 * not wiping them. Notes longer than the table allows are shortened, and said so.
 */
function readNotesCell(raw: string, repair: (message: string) => void): CellReading<string> {
  if (raw.trim() === "") return { forNewColor: "" };
  let notes = raw;
  if (notes.length > MAX_NOTES_LENGTH) {
    notes = notes.slice(0, MAX_NOTES_LENGTH);
    repair("notes were too long and were shortened");
  }
  return { given: notes, forNewColor: notes };
}

/** How readOptionCell reads one dropdown column. */
interface OptionColumn<T extends string> {
  /** The stored ids, e.g. `"dd:plastic"`. */
  options: readonly T[];
  /** What the user sees for each, e.g. `"Plastic"`. */
  labelOf: (option: T) => string;
  /** What a blank cell gives a new colour. */
  blank: T;
  /** What a value matching nothing, or more than one option, gives a new colour. */
  unknown: T;
  /** How messages name the column, e.g. "size". */
  fieldLabel: string;
}

/**
 * Lower case with spaces, underscores and hyphens removed, so "K-Plank",
 * "k plank" and "KPLANK" all compare equal.
 */
const collapseOptionText = (text: string) => text.toLowerCase().replace(/[\s_-]+/g, "");

/**
 * One of a dropdown's options, from either its display name ("Plastic") or its
 * stored id ("dd:plastic", or "plastic" without the authority prefix) — a file
 * this app wrote carries names, and one assembled from a saved design might
 * carry ids. Matched without regard to case, spaces or hyphens, and by the start
 * of the display name as well as the whole of it — so "Lamp" finds "Lamping" and
 * "Trans" finds "Translucent". People abbreviate in their own spreadsheets, and a
 * column of shortened brand names is otherwise a column of "Other".
 *
 * A whole match is tried first and wins outright. That matters only if some
 * option ever becomes the start of another ("Standard" beside a later "Standard
 * Plus"), which no list does today — but by then the value written in every
 * existing file would suddenly be ambiguous, and it should keep meaning what it
 * has always meant.
 *
 * A start that fits more than one option is *not* guessed at. "S" is the start
 * of both Standard and Storm, "L" of both Lamping and Lion, and "Mi" of both Mini
 * and Micro, so choosing one would quietly mislabel half an inventory; those
 * are not given, and say what they were torn between, as does a value matching
 * nothing at all. A matched colour then keeps its own value, and a new one gets
 * the column's `unknown` value.
 */
function readOptionCell<T extends string>(raw: string, column: OptionColumn<T>): CellReading<T> {
  const { options, labelOf, blank, unknown, fieldLabel } = column;
  const written = raw.trim();
  if (written === "") return { forNewColor: blank };
  const wanted = collapseOptionText(written);

  const whole = options.find((option) =>
    [labelOf(option), option, option.replace(/^[a-z]+:/, "")].some(
      (candidate) => collapseOptionText(candidate) === wanted,
    ),
  );
  if (whole) return { given: whole, forNewColor: whole };

  const started = options.filter((option) =>
    collapseOptionText(labelOf(option)).startsWith(wanted),
  );
  if (started.length === 1) return { given: started[0], forNewColor: started[0] };

  return {
    forNewColor: unknown,
    unusable: {
      problem:
        started.length > 1
          ? `${fieldLabel} "${truncateForMessage(written)}" could be ${orList(started.map(labelOf))}`
          : `${fieldLabel} "${truncateForMessage(written)}" is not known`,
      replacementForNewColor: labelOf(unknown),
    },
  };
}

/** "Standard or Storm"; "Don, Dragon or Other" — for naming what a value could have been. */
function orList(values: readonly string[]): string {
  if (values.length <= 1) return values.join("");
  return `${values.slice(0, -1).join(", ")} or ${values[values.length - 1]}`;
}

/**
 * The number out of an id column — a bare "7" as this app writes it, or "INV-7"
 * as it wrote it before inventory numbers lost their prefix, so older files
 * still keep their colours attached. Undefined means the row stated no id and
 * should be matched against the old inventory instead.
 */
function parseExplicitId(raw: string, repair: (message: string) => void): number | undefined {
  const written = raw.trim();
  if (written === "") return undefined;
  const match = /^(?:inv-)?(\d+)$/i.exec(written);
  const inventoryNumber = match ? Number(match[1]) : NaN;
  if (!Number.isInteger(inventoryNumber) || inventoryNumber < 1) {
    repair(`id "${truncateForMessage(written)}" is not an inventory id, matched by name instead`);
    return undefined;
  }
  return inventoryNumber;
}

/**
 * A GDCID column's value: `gdcid` in its standard form, or `unusableGdcid`, the
 * text as written, for a value that isn't a GDCID. Neither for a blank cell.
 *
 * A value that isn't a GDCID is not reported here, because what the row gets
 * instead isn't known yet: a matched colour keeps its own GDCID, and a new one
 * is given a new GDCID. resolveGdcids reports it once that is settled. Either
 * way the row is kept, since a row is never worth losing over its id.
 */
function readGdcidCell(raw: string): Pick<ParsedRow, "gdcid" | "unusableGdcid"> {
  const written = raw.trim();
  if (written === "") return {};
  const gdcid = normalizeGdcid(written);
  return gdcid === null ? { unusableGdcid: written } : { gdcid };
}

/** Keeps a quoted value out of a message from running away with the dialog. */
function truncateForMessage(value: string): string {
  return value.length > 24 ? `${value.slice(0, 24)}…` : value;
}