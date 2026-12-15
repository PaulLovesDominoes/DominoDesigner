import { RiEyeLine } from "@remixicon/react";

import { useStore } from "@/store";
import type { DominoSwatch } from "./dominoSwatches";
import { useMenuPosition } from "./useMenuPosition";
import styles from "./DominoSwatchMenu.module.css";

interface Props {
  swatch: DominoSwatch;
  /** Bounding rect of the caret button this menu hangs off. */
  anchor: DOMRect;
  onClose: () => void;
}

/**
 * The per-swatch command menu: select the dominoes of this swatch; for the Hide
 * swatch only, unhide the ones currently selected; and for an inventory color,
 * make it inactive in this build.
 *
 * Structured after DDObjectMenu, including the reason for `position: fixed`:
 * the sidebar sets overflow-y, which makes overflow-x compute to auto as well,
 * so it clips on both axes and an absolutely positioned menu would be cut off.
 */
export default function DominoSwatchMenu({ swatch, anchor, onClose }: Props) {
  const selectDominoesBySwatch = useStore((s) => s.selectDominoesBySwatch);
  const unhideSelectedDominoes = useStore((s) => s.unhideSelectedDominoes);
  const setColorActive = useStore((s) => s.setColorActive);
  // An inventory color's inventory number, or null for the two specials.
  // Copied into a constant so TypeScript keeps knowing it is a number inside
  // the click handler below.
  const inventoryNumber = typeof swatch.id === "number" ? swatch.id : null;

  const { menuRef, menuPosition } = useMenuPosition(anchor);

  const run = (action: () => void) => () => {
    action();
    onClose();
  };

  return (
    <>
      <div className={styles.backdrop} onClick={onClose} />
      <div ref={menuRef} className={styles.menu} style={menuPosition} role="menu">
        {/* Hide only. Acts on the selection rather than on every hidden domino,
            so it pairs with this menu's own Select: select the hidden ones,
            then unhide them.

            The separator is inside this block so it comes and goes with Unhide.
            Left outside, a colour swatch's menu would open with a rule floating
            above Select and nothing at all above the rule. */}
        {swatch.canUnhide && (
          <>
            <button
              className={styles.item}
              role="menuitem"
              onClick={run(unhideSelectedDominoes)}
            >
              <RiEyeLine size={16} />
              Unhide
            </button>
            <div className={styles.separator} />
          </>
        )}
        <button
          className={styles.item}
          role="menuitem"
          onClick={run(() => selectDominoesBySwatch(swatch.id, "replace"))}
        >
          Select
        </button>
        <button
          className={styles.item}
          role="menuitem"
          onClick={run(() => selectDominoesBySwatch(swatch.id, "add"))}
        >
          Add Select
        </button>
        <button
          className={styles.item}
          role="menuitem"
          onClick={run(() => selectDominoesBySwatch(swatch.id, "remove"))}
        >
          Deselect
        </button>
        {/* Narrows rather than grows: of what's already selected, keep only what
            matches. Reads naturally for the specials too — on Hide it leaves
            just the hidden dominoes among those selected. */}
        <button
          className={styles.item}
          role="menuitem"
          onClick={run(() => selectDominoesBySwatch(swatch.id, "intersect"))}
        >
          Deselect others
        </button>
        {/* Inventory colors only: the two specials are always offered. The
            dominoes already this color keep it; the swatch moves down to the
            inactive colors, where one click makes it active again. */}
        {inventoryNumber !== null && (
          <>
            <div className={styles.separator} />
            <button
              className={styles.item}
              role="menuitem"
              onClick={run(() => setColorActive(inventoryNumber, false))}
            >
              Make Inactive
            </button>
          </>
        )}
      </div>
    </>
  );
}