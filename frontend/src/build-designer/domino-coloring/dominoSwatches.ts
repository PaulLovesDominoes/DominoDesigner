import { readableTextColor, rgbBytesToHex } from "../../utils/color";
import { keyLabel } from "../../utils/platform";
import { DEFAULT_DOMINO_COLOR } from "../dominoes/object-model";
import {
  HIDE_SWATCH_ID,
  UNASSIGNED_SWATCH_ID,
  type DominoSwatchId,
} from "../dominoes/swatches";
import {
  brandLabel,
  colorableInventoryEntries,
  finishLabel,
  inactiveColorableInventoryEntries,
  materialLabel,
  type InventoryEntry,
} from "../../domino-inventory/object-model";
import type { FormFactorId } from "../../form-factors/registry";

/**
 * How a swatch is drawn, for DominoColorPanel. The two special swatches and the
 * inventory colors are flattened into one shape here so the panel's render loop
 * stays a single code path with no per-kind branching in its JSX — the same
 * reason `background` is a free-form CSS value rather than a hex string, which
 * is what lets Hide's hatch and a solid color share one `style` prop.
 *
 * Behaviour is not here: everything a swatch *does* is keyed by id in
 * dominoes/appStoreSlice.ts.
 */
export interface DominoSwatch {
  /**
   * An inventory color's inventory number, or one of the two specials' names.
   * `typeof id === "number"` is the test for "an inventory color".
   */
  id: DominoSwatchId;
  /** Caption under the chip. */
  name: string;
  /** Text inside the chip — an inventory shortcut, or a key name for the specials. */
  shortcutLabel: string;
  /** Any CSS background value. */
  background: string;
  textColor: string;
  /** Hover text, or null for no tip at all (both special swatches). */
  tip: string | null;
  /** Whether the swatch's menu offers Unhide above the selection commands. */
  canUnhide: boolean;
  /**
   * Whether it is one of the inventory's Other Dominoes — a color the user
   * doesn't own. It works as any other color does; the panel only badges it,
   * so its dominoes can be found and repainted if need be.
   */
  inOtherDominoes: boolean;
}

// Diagonal hatch: reads as "not a color" next to a grid of flat colors, without
// resembling any domino that could actually be on the plane.
const HIDE_HATCH =
  "repeating-linear-gradient(45deg, var(--color-chrome-2) 0 5px, var(--color-border) 5px 10px)";

const UNASSIGNED_COLOR = rgbBytesToHex(DEFAULT_DOMINO_COLOR);

/** The swatch for one inventory color. */
function inventorySwatchFor(entry: InventoryEntry): DominoSwatch {
  return {
    id: entry.inventoryNumber,
    name: entry.colorName,
    shortcutLabel: entry.shortcut,
    background: entry.color,
    textColor: readableTextColor(entry.color),
    tip:
      `${entry.colorName} — ${entry.inOtherDominoes ? "in Other Dominoes, not your inventory. " : ""}` +
      `${materialLabel(entry.material)}, ${finishLabel(entry.finish)}, ${brandLabel(entry.brand)}`,
    canUnhide: false,
    inOtherDominoes: entry.inOtherDominoes === true,
  };
}

/**
 * One swatch per inventory color in the element's `formFactor` that the build
 * has *not* made active — the panel's dimmed inactive section, where clicking
 * one makes it active (see inactiveColorableInventoryEntries).
 */
export function inactiveDominoSwatches(
  entries: readonly InventoryEntry[],
  formFactor: FormFactorId,
  activeColorIds: readonly number[],
): DominoSwatch[] {
  return inactiveColorableInventoryEntries(entries, formFactor, activeColorIds).map(inventorySwatchFor);
}

/**
 * Hide and Unassigned first, then one swatch per inventory entry usable on the
 * element — active in the build (`activeColorIds`), and in the element's
 * `formFactor` (see colorableInventoryEntries).
 *
 * The specials' shortcutLabels name the *keys* that apply them, which the
 * shortcut-typing buffer can never match — it only ever compares against
 * inventory entries' own `shortcut` field, so typing D-E-L does nothing here.
 * Those two names come from `platform.ts` rather than being written out, since
 * which key applies them differs by machine: a MacBook has no forward Delete,
 * so Hide is Shift+Backspace there and the chip has to say so.
 *
 * `includeSpecials` is false while image mapping is on: neither special means
 * anything to a palette of colours a picture can be mapped onto. Leaving them
 * out here rather than in the panel's JSX is also what lets the panel treat
 * every swatch it draws in that mode as an inventory entry.
 */
export function dominoSwatches(
  entries: readonly InventoryEntry[],
  formFactor: FormFactorId,
  activeColorIds: readonly number[],
  includeSpecials = true,
): DominoSwatch[] {
  const inventorySwatches = colorableInventoryEntries(entries, formFactor, activeColorIds).map(inventorySwatchFor);
  if (!includeSpecials) return inventorySwatches;

  return [
    {
      id: HIDE_SWATCH_ID,
      name: "Hide",
      shortcutLabel: keyLabel("hide"),
      background: HIDE_HATCH,
      textColor: "var(--color-text)",
      tip: null,
      canUnhide: true,
      inOtherDominoes: false,
    },
    {
      id: UNASSIGNED_SWATCH_ID,
      name: "Unassigned",
      shortcutLabel: keyLabel("unassign"),
      // Derived from the color an unpainted domino actually renders as, so the
      // swatch and the dominoes it produces can't drift apart.
      background: UNASSIGNED_COLOR,
      textColor: readableTextColor(UNASSIGNED_COLOR),
      tip: null,
      canUnhide: false,
      inOtherDominoes: false,
    },
    ...inventorySwatches,
  ];
}