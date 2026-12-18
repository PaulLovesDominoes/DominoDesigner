/**
 * The Domino Inventory catalog: domino *types* available to build with (color,
 * material, finish, brand, stock count), as distinct from `dominoes/` which
 * stores per-instance placed dominoes on the build plane. Kept in browser
 * storage by inventoryStorage.ts.
 */

import {
  DEFAULT_FORM_FACTOR_ID,
  FORM_FACTOR_IDS,
  getFormFactorLabel,
  type FormFactorId,
} from "../form-factors/registry";

// ---- Material, finish and brand ----
//
// Each is stored as a `dd:` id — the form the build model format writes —
// and shown through a table of display names. The tables are in the order the
// dropdowns list them. A `dd:` id says Domino Designer defines what the value
// means; a different prefix is left free for values a user defines later.

export const MATERIAL_LABELS = {
  "dd:plastic": "Plastic",
  "dd:wood": "Wood",
  "dd:other": "Other",
} as const;
export type InventoryMaterial = keyof typeof MATERIAL_LABELS;
export const MATERIAL_OPTIONS = Object.keys(MATERIAL_LABELS) as InventoryMaterial[];

// Named `finish` (not `type`) — `type` is reserved for DDObject discriminants
// elsewhere in this codebase. The UI column header reads "Finish" too.
export const FINISH_LABELS = {
  "dd:standard": "Standard",
  "dd:clear": "Clear",
  "dd:translucent": "Translucent",
  "dd:metallic": "Metallic",
  "dd:storm": "Storm",
  "dd:other": "Other",
} as const;
export type InventoryFinish = keyof typeof FINISH_LABELS;
export const FINISH_OPTIONS = Object.keys(FINISH_LABELS) as InventoryFinish[];

export const BRAND_LABELS = {
  "dd:h5": "H5",
  "dd:lamping": "Lamping",
  "dd:don": "Don",
  "dd:bulk": "Bulk",
  "dd:greyhound": "Greyhound",
  "dd:lion": "Lion",
  "dd:dragon": "Dragon",
  "dd:centennial": "Centennial",
  "dd:other": "Other",
} as const;
export type InventoryBrand = keyof typeof BRAND_LABELS;
export const BRAND_OPTIONS = Object.keys(BRAND_LABELS) as InventoryBrand[];

export const materialLabel = (id: InventoryMaterial): string => MATERIAL_LABELS[id];
export const finishLabel = (id: InventoryFinish): string => FINISH_LABELS[id];
export const brandLabel = (id: InventoryBrand): string => BRAND_LABELS[id];
/** A form factor's display name — the inventory's Size column. Its list lives in form-factors/. */
export const formFactorLabel = (id: FormFactorId): string => getFormFactorLabel(id);

/**
 * The inventory colours that can be used on an element made of `formFactor`
 * dominoes: those in that form factor that the build has made active
 * (`activeColorIds`, inventory numbers — the build model slice's). This is the
 * one answer every colouring route reads — the swatch panel, the shortcut keys,
 * and an image mapping run's palette — so none of them can offer a colour the
 * element could not really be built in, or one the build has put aside.
 *
 * A number in `activeColorIds` for a colour since deleted from the inventory
 * simply matches nothing. A colour in Other Dominoes is included like any
 * other: the build may be painted with it (see InventoryEntry's
 * `inOtherDominoes`).
 */
export function colorableInventoryEntries(
  entries: readonly InventoryEntry[],
  formFactor: FormFactorId,
  activeColorIds: readonly number[],
): InventoryEntry[] {
  const active = new Set(activeColorIds);
  return entries.filter((e) => e.formFactor === formFactor && active.has(e.inventoryNumber));
}

/**
 * The rest of `formFactor`'s inventory colours: those the build has not made
 * active, which the swatch panel offers to make active.
 */
export function inactiveColorableInventoryEntries(
  entries: readonly InventoryEntry[],
  formFactor: FormFactorId,
  activeColorIds: readonly number[],
): InventoryEntry[] {
  const active = new Set(activeColorIds);
  return entries.filter((e) => e.formFactor === formFactor && !active.has(e.inventoryNumber));
}

/**
 * The form factors the inventory has at least one colour in, in the registry's
 * order. An element can only be coloured from its own form factor's entries, so
 * these are the sizes worth making an element in; a field's Size dropdown
 * offers the rest greyed out. Every owned colour counts here, active in the
 * build or not, since a build can make any of them active. Other Dominoes
 * don't: a size the user owns no colours in is not one to start a new element
 * in.
 */
export function inventoryFormFactors(entries: readonly InventoryEntry[]): FormFactorId[] {
  const present = new Set(ownedInventoryEntries(entries).map((e) => e.formFactor));
  return FORM_FACTOR_IDS.filter((id) => present.has(id));
}

/**
 * The form factor a new element starts with: `preferred` (the one last chosen)
 * if the inventory still has colours in it, otherwise the first that it does —
 * so a new field is never made in a size it could not be coloured in. Falls
 * back to the default form factor only for an empty inventory, where every size
 * is equally uncolourable.
 */
export function startingFormFactor(
  preferred: FormFactorId,
  entries: readonly InventoryEntry[],
): FormFactorId {
  const available = inventoryFormFactors(entries);
  if (available.includes(preferred)) return preferred;
  return available[0] ?? DEFAULT_FORM_FACTOR_ID;
}

// The longest text each field holds: the table's cells stop typing there, and
// a CSV or an imported design is cut to fit.
export const MAX_COLOR_NAME_LENGTH = 20;
export const MAX_SHORTCUT_LENGTH = 3;
export const MAX_NOTES_LENGTH = 100;

export interface InventoryEntry {
  /**
   * The entry's inventory number: its identity within this inventory, and what
   * a painted domino stores as its color (DominoData.colorIds), and the index
   * into colorLookupStore.ts's rgbById table. Never reused once minted — see
   * the inventory slice's nextInventoryNumber.
   */
  inventoryNumber: number;
  /**
   * This colour's Global Domino Color ID — see "GDCID" below. Unlike
   * `inventoryNumber`, which only means something inside this one inventory, it goes
   * wherever the colour goes (a CSV, a saved design, another builder's
   * inventory), so a design can find the colour again whatever has changed
   * about it since.
   */
  gdcid: string;
  colorName: string;
  /** "#rrggbb", lowercase — the same shape ColorField already speaks. */
  color: string;
  /**
   * Which kind of domino this is, shown as the Size column. A color belongs to
   * one form factor, so the same color in two sizes is two entries.
   */
  formFactor: FormFactorId;
  material: InventoryMaterial;
  finish: InventoryFinish;
  brand: InventoryBrand;
  /** Non-negative integer count of dominoes of this type on hand. */
  available: number;
  /** At most MAX_SHORTCUT_LENGTH characters. */
  shortcut: string;
  /** At most MAX_NOTES_LENGTH characters. */
  notes: string;
  /**
   * Set on a colour listed under Other Dominoes rather than My Dominoes: one
   * the user doesn't own, or no longer does — deleted from My Dominoes, left
   * out of an uploaded inventory, or brought in by an imported build. It keeps
   * its number and everything describing it, so builds painted with it still
   * draw, export and plan with it. Only the Other Dominoes tab's trash can
   * removes it for good, and only once no stored build uses it.
   *
   * Inside a build it is a colour like any other — it can be made active,
   * painted with, and its dominoes selected — and is marked wherever a swatch
   * is drawn. Absent on every colour the user owns.
   */
  inOtherDominoes?: true;
}

/** The colours the user owns: My Dominoes, every entry not in Other Dominoes. */
export function ownedInventoryEntries(entries: readonly InventoryEntry[]): InventoryEntry[] {
  return entries.filter((entry) => !entry.inOtherDominoes);
}

/** The colours listed under Other Dominoes. */
export function otherDominoesEntries(entries: readonly InventoryEntry[]): InventoryEntry[] {
  return entries.filter((entry) => entry.inOtherDominoes);
}

/**
 * The entry moved to Other Dominoes. Its available count is kept, so putting
 * it back in My Dominoes — after a delete made by mistake, say — gives the
 * count back too.
 */
export function movedToOtherDominoes(entry: InventoryEntry): InventoryEntry {
  return { ...entry, inOtherDominoes: true };
}

/** The entry back in My Dominoes. */
export function movedToMyDominoes(entry: InventoryEntry): InventoryEntry {
  const { inOtherDominoes: _otherDominoesFlag, ...ownedEntry } = entry;
  return ownedEntry;
}

export type InventorySortColumn =
  | "colorName"
  | "color"
  | "formFactor"
  | "material"
  | "finish"
  | "brand"
  | "available"
  | "shortcut";
// "notes" is deliberately excluded — the spec says Notes' header is not
// sortable. "select" has no sort meaning; its header hosts a select-all
// checkbox instead (see InventoryTable.tsx).

/**
 * Default for a new row's dropdown fields: whichever option is most frequent
 * across existing entries, tie-broken by declared option order (an option
 * only replaces the current best on a strict count improvement, so equal
 * counts keep whichever option appears earlier in `options`).
 */
export function modeDefault<T extends string>(
  entries: readonly InventoryEntry[],
  field: "formFactor" | "material" | "finish" | "brand",
  options: readonly T[],
): T {
  const counts = new Map<T, number>();
  for (const entry of entries) {
    const value = entry[field] as T;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  let best = options[0];
  let bestCount = -1;
  for (const option of options) {
    const count = counts.get(option) ?? 0;
    if (count > bestCount) {
      bestCount = count;
      best = option;
    }
  }
  return best;
}

/** Default swatch for a brand-new row — no color is specified by the spec. */
export const NEW_ENTRY_COLOR = "#808080";

/**
 * The 11 seed rows. Hardcoded literals rather than a generic
 * name-to-shortcut/hex derivation function: this is fixed, one-time seed data
 * for exactly these 11 known names, never recomputed at runtime, so a general
 * derivation algorithm here would be premature abstraction. Shortcuts are the
 * first letter(s) of the name, extended where needed to avoid collisions.
 *
 * **Each row's GDCID is fixed for good.** These rows are rebuilt on every page
 * load, so a GDCID made up afresh each time would stop every saved design
 * matching plain Red after a reload. Never renumber or reuse one — saved designs
 * and other builders' inventories hold them. They are plain numbers rather than
 * names like "GDCred" on purpose, so nobody takes the pattern as an invitation
 * to invent named GDCIDs of their own.
 */
const SEED_ROWS: Array<[gdcid: string, name: string, hex: string, shortcut: string]> = [
  ["GDC0", "Black", "#1a1a1a", "1"],
  ["GDC1", "White", "#f5f5f5", "9"],
  ["GDC2", "Red", "#e80000", "R"],
  ["GDC3", "Blue", "#1565c0", "B"],
  ["GDC4", "Orange", "#ff790b", "O"],
  ["GDC5", "Brown", "#7e4216", "W"],
  ["GDC6", "Pink", "#ec6f9b", "K"],
  ["GDC7", "Teal", "#009671", "T"],
  ["GDC8", "Yellow", "#fbc02d", "Y"],
  ["GDC9", "Purple", "#7b1fa2", "P"],
  ["GDC10", "Green", "#029c0a", "G"],
];

/** Fresh seed inventory: called once from appStoreSlice.ts's initial state. */
export function createSeedInventory(): InventoryEntry[] {
  return SEED_ROWS.map(([gdcid, colorName, color, shortcut], i) => ({
    inventoryNumber: i + 1,
    gdcid,
    colorName,
    color,
    formFactor: DEFAULT_FORM_FACTOR_ID,
    material: "dd:plastic",
    finish: "dd:standard",
    brand: "dd:other",
    available: 100,
    shortcut,
    notes: "Initial default color",
  }));
}

// ---- GDCID (Global Domino Color ID) ----
//
// One inventory row's kind of domino, wherever that row travels: renamed,
// renumbered, written to a CSV and read back, or saved inside a design and
// opened by another builder. Matching a design's colours against an inventory
// tries it first (build-model/file/matchPalette.ts). It names a row, not a
// product in some catalogue — a shared registry of real dominoes may come
// later, and its ids would be GDCIDs too.
//
// Every GDCID is "GDC" followed by letters and digits, so one is easy to spot
// in a file, and they are compared ignoring case. normalizeGdcid puts one into
// a single standard form on the way in, so everything after that compares with
// plain equality.

const GDCID_PREFIX = "GDC";
/**
 * Random characters in a new GDCID. Long enough that ids made independently by
 * every builder can share one future registry without two ever colliding; a
 * handful fewer would start colliding once a few million colours existed.
 */
export const RANDOM_GDCID_LENGTH = 12;
const GDCID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
/** Longest GDCID accepted from a file — far beyond any this app makes. */
const MAX_GDCID_LENGTH = 40;
const GDCID_PATTERN = /^gdc[0-9a-z]+$/i;

/** A brand-new GDCID, for a colour that has never had one. */
export function newGdcid(): string {
  // Bytes from the browser's secure random source, each turned into one
  // character. A byte at or above the largest multiple of the alphabet's
  // length is thrown away and redrawn, so every character is equally likely.
  const usableBelow = 256 - (256 % GDCID_ALPHABET.length);
  let random = "";
  while (random.length < RANDOM_GDCID_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(RANDOM_GDCID_LENGTH))) {
      if (byte < usableBelow && random.length < RANDOM_GDCID_LENGTH) {
        random += GDCID_ALPHABET[byte % GDCID_ALPHABET.length];
      }
    }
  }
  return GDCID_PREFIX + random;
}

/**
 * A GDCID read from outside the app (a CSV, a design file) in its standard
 * form — "GDC" in capitals and the rest in lower case — or null if it isn't
 * one at all.
 */
export function normalizeGdcid(written: string): string | null {
  const trimmed = written.trim();
  if (trimmed.length > MAX_GDCID_LENGTH || !GDCID_PATTERN.test(trimmed)) return null;
  return GDCID_PREFIX + trimmed.slice(GDCID_PREFIX.length).toLowerCase();
}

/** What a colour must still be to keep a default colour's GDCID. */
export interface GdcidDefiningFields {
  gdcid: string;
  /** "#rrggbb", lowercase. */
  color: string;
  formFactor: string;
  material: string;
  finish: string;
  brand: string;
}

let defaultColorsByGdcid: Map<string, InventoryEntry> | undefined;

/**
 * True when a colour carries one of the default colours' GDCIDs but is no
 * longer exactly that default.
 *
 * A default GDCID is a promise that the colour is the default one, which is
 * what lets any two builders' Reds match. So a colour that has been changed —
 * its colour, size, material, finish or brand — must not go on claiming it.
 * Its name, count, shortcut, notes and active switch are the builder's own
 * business and don't count: renaming Red keeps it the default Red.
 */
export function isAlteredDefaultColor(fields: GdcidDefiningFields): boolean {
  // Built on first use rather than when this module loads, so nothing here
  // reads the form-factor registry during module loading.
  defaultColorsByGdcid ??= new Map(createSeedInventory().map((entry) => [entry.gdcid, entry]));
  const defaultColor = defaultColorsByGdcid.get(fields.gdcid);
  if (!defaultColor) return false;
  return (
    fields.color !== defaultColor.color ||
    fields.formFactor !== defaultColor.formFactor ||
    fields.material !== defaultColor.material ||
    fields.finish !== defaultColor.finish ||
    fields.brand !== defaultColor.brand
  );
}

/**
 * The entry as it is, or with a new GDCID if it has been changed away from
 * the default colour whose GDCID it carries (see isAlteredDefaultColor).
 * Every route that can change or bring in an entry goes through this: an edit
 * in the table, a CSV upload, and a colour added by importing a design.
 */
export function withDefaultGdcidChecked<T extends GdcidDefiningFields>(entry: T): T {
  return isAlteredDefaultColor(entry) ? { ...entry, gdcid: newGdcid() } : entry;
}

/**
 * The inventory number that follows a set of entries: one past the highest
 * inventoryNumber present, so a newly minted number can never collide with an
 * existing row.
 *
 * Derived rather than stated alongside the seed data, because the two would
 * drift the moment a seed row is added. Derived from the *entries* rather than
 * from SEED_ROWS.length specifically so it still holds for an inventory that
 * didn't come from the seed at all — a server-supplied catalog won't
 * necessarily be numbered 1..N, or be contiguous.
 */
export function nextInventoryNumberFor(entries: readonly InventoryEntry[]): number {
  return entries.reduce((max, entry) => Math.max(max, entry.inventoryNumber), 0) + 1;
}

// ---- Color-wheel sort ----

/**
 * True for a color with R = G = B (black/white/grey) — these have no hue and
 * sort as their own group ahead of every chromatic color.
 */
function isAchromatic(hex: string): boolean {
  const r = hex.slice(1, 3);
  const g = hex.slice(3, 5);
  const b = hex.slice(5, 7);
  return r === g && g === b;
}

/**
 * Hex -> [hue, lightness]. Hue is the standard HSL hue (0-360), i.e. literal
 * position on the color wheel (0 for an achromatic color, where hue is
 * undefined). Lightness is the plain average of the three raw channel values
 * (0-1) — the same "brightness" measure used throughout this module, not HSL's
 * (max+min)/2 lightness.
 */
export function hexToHueLightness(hex: string): [hue: number, lightness: number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const lightness = (r + g + b) / 3;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return [0, lightness]; // achromatic: hue undefined, treat as 0

  const d = max - min;
  let h: number;
  switch (max) {
    case r:
      h = (g - b) / d + (g < b ? 6 : 0);
      break;
    case g:
      h = (b - r) / d + 2;
      break;
    default:
      h = (r - g) / d + 4;
  }
  return [h * 60, lightness];
}

/**
 * Signed comparator for the Color column: every achromatic color (black,
 * white, grey — R = G = B) sorts ahead of every chromatic color, ordered
 * among themselves by lightness; chromatic colors sort by hue, then by
 * lightness as a tiebreak.
 */
export function compareColor(a: string, b: string): number {
  const achromaticA = isAchromatic(a);
  const achromaticB = isAchromatic(b);
  if (achromaticA !== achromaticB) return achromaticA ? -1 : 1;

  const [hueA, lightA] = hexToHueLightness(a);
  const [hueB, lightB] = hexToHueLightness(b);
  if (achromaticA) return lightA - lightB;
  return hueA !== hueB ? hueA - hueB : lightA - lightB;
}

/** New entries are named "New Color" (see addInventoryEntry in appStoreSlice.ts). */
const NEW_ENTRY_NAME_PREFIX = "New ";

/** A not-yet-renamed new entry, pinned to the top of every sort. */
export function isNewEntry(entry: InventoryEntry): boolean {
  return entry.colorName.startsWith(NEW_ENTRY_NAME_PREFIX);
}

/** Comparator dispatch used by sortInventoryEntries for every sortable column. */
export function compareInventoryEntries(
  a: InventoryEntry,
  b: InventoryEntry,
  column: InventorySortColumn,
): number {
  switch (column) {
    case "color":
      return compareColor(a.color, b.color);
    case "available":
      return a.available - b.available;
    case "colorName":
    case "shortcut":
      return a[column].localeCompare(b[column]);
    // These four sort by what the user sees, not by their stored ids, which
    // order differently ("dd:h5" against "H5").
    case "formFactor":
      return formFactorLabel(a.formFactor).localeCompare(formFactorLabel(b.formFactor));
    case "material":
      return materialLabel(a.material).localeCompare(materialLabel(b.material));
    case "finish":
      return finishLabel(a.finish).localeCompare(finishLabel(b.finish));
    case "brand":
      return brandLabel(a.brand).localeCompare(brandLabel(b.brand));
  }
}

/**
 * The inventory in the order the table shows it: a fresh copy, never a sort in
 * place, since sorting must not disturb the stored array.
 *
 * A not-yet-renamed "New ..." entry always comes first, whatever column is
 * chosen and whichever way round it points — it is a primary key ahead of the
 * chosen column, not something a descending sort should be allowed to bury at
 * the bottom. That is why the direction is applied to the column comparator
 * rather than by reversing the finished result.
 *
 * Shared with the CSV export, so a downloaded file lists the colours in the
 * order the user is looking at rather than in whatever order the store holds.
 */
export function sortInventoryEntries(
  entries: readonly InventoryEntry[],
  column: InventorySortColumn | null,
  direction: "asc" | "desc",
): InventoryEntry[] {
  const directionSign = direction === "desc" ? -1 : 1;
  return [...entries].sort((a, b) => {
    const newA = isNewEntry(a);
    const newB = isNewEntry(b);
    if (newA !== newB) return newA ? -1 : 1;
    if (!column) return 0;
    return directionSign * compareInventoryEntries(a, b, column);
  });
}