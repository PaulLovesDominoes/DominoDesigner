/**
 * The Domino Inventory catalog: domino *types* available to build with (color,
 * material, finish, brand, stock count), as distinct from `dominoes/` which
 * stores per-instance placed dominoes on the build plane. Ephemeral like the
 * rest of the store — reseeded fresh on every load, never persisted.
 */

import {
  DEFAULT_FORM_FACTOR_ID,
  FORM_FACTOR_IDS,
  getFormFactorLabel,
  type FormFactorId,
} from "../form-factors/registry";

// ---- Material, finish and brand ----
//
// Each is stored as a `dd:` id — the form the design document format writes —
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
 * dominoes: the active ones in that form factor. This is the one answer every
 * colouring route reads — the swatch panel, the shortcut keys, and an image
 * mapping run's palette — so none of them can offer a colour the element could
 * not really be built in.
 */
export function colorableInventoryEntries(
  entries: readonly InventoryEntry[],
  formFactor: FormFactorId,
): InventoryEntry[] {
  return entries.filter((e) => e.active && e.formFactor === formFactor);
}

/**
 * The form factors the inventory has at least one active colour in, in the
 * registry's order. An element can only be coloured from its own form factor's
 * entries, so these are the sizes worth making an element in; a field's Size
 * dropdown offers the rest greyed out.
 */
export function inventoryFormFactors(entries: readonly InventoryEntry[]): FormFactorId[] {
  const present = new Set(entries.filter((e) => e.active).map((e) => e.formFactor));
  return FORM_FACTOR_IDS.filter((id) => present.has(id));
}

/**
 * The form factor a new element starts with: `preferred` (the one last chosen)
 * if the inventory still has colours in it, otherwise the first that it does —
 * so a new field is never made in a size it could not be coloured in. Falls
 * back to the default form factor only for an inventory with no active colours
 * at all, where every size is equally uncolourable.
 */
export function startingFormFactor(
  preferred: FormFactorId,
  entries: readonly InventoryEntry[],
): FormFactorId {
  const available = inventoryFormFactors(entries);
  if (available.includes(preferred)) return preferred;
  return available[0] ?? DEFAULT_FORM_FACTOR_ID;
}

export type InventoryEntryId = `INV-${number}`;

export interface InventoryEntry {
  id: InventoryEntryId;
  /**
   * The same number embedded in `id` ("INV-{n}"), carried alongside it so
   * nothing performance-sensitive ever has to parse it back out — used
   * directly as the array index in DominoData.colorIds and
   * colorLookupStore.ts's rgbById table. Always minted together with `id`
   * from the same source number, so the two can never drift.
   */
  numericId: number;
  active: boolean;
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
  /** Max 3 characters. */
  shortcut: string;
  /** Max 100 characters. */
  notes: string;
}

export type InventorySortColumn =
  | "active"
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
 */
const SEED_ROWS: Array<[name: string, hex: string, shortcut: string]> = [
  ["Black", "#1a1a1a", "1"],
  ["White", "#f5f5f5", "9"],
  ["Red", "#e80000", "R"],
  ["Blue", "#1565c0", "B"],
  ["Orange", "#ff790b", "O"],
  ["Brown", "#7e4216", "W"],
  ["Pink", "#ec6f9b", "K"],
  ["Teal", "#009671", "T"],
  ["Yellow", "#fbc02d", "Y"],
  ["Purple", "#7b1fa2", "P"],
  ["Green", "#029c0a", "G"],
];

/** Fresh seed inventory: called once from appStoreSlice.ts's initial state. */
export function createSeedInventory(): InventoryEntry[] {
  return SEED_ROWS.map(([colorName, color, shortcut], i) => ({
    id: `INV-${i + 1}` as InventoryEntryId,
    numericId: i + 1,
    active: true,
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

/**
 * The "INV-{n}" counter value that follows a set of entries: one past the
 * highest numericId present, so a newly minted id can never collide with an
 * existing row.
 *
 * Derived rather than stated alongside the seed data, because the two would
 * drift the moment a seed row is added. Derived from the *entries* rather than
 * from SEED_ROWS.length specifically so it still holds for an inventory that
 * didn't come from the seed at all — a server-supplied catalog won't
 * necessarily be numbered 1..N, or be contiguous.
 */
export function nextInventoryNumberFor(entries: readonly InventoryEntry[]): number {
  return entries.reduce((max, entry) => Math.max(max, entry.numericId), 0) + 1;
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
    case "active":
      return Number(a.active) - Number(b.active);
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