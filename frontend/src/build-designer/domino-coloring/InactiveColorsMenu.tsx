import { useStore } from "@/store";
import type { FormFactorId } from "@/form-factors/registry";
import { useMenuPosition } from "./useMenuPosition";
// The same look as a swatch's own menu, so the panel's two kinds of menu match.
import styles from "./DominoSwatchMenu.module.css";

interface Props {
  /** The form factor of the element being colored: every command acts on its colors only. */
  formFactor: FormFactorId;
  /** Whether any color of that form factor is inactive, for Activate All. */
  hasInactiveColors: boolean;
  /** Whether any color of that form factor is active, for Deactivate All. */
  hasActiveColors: boolean;
  /** Bounding rect of the ⋮ button this menu hangs off. */
  anchor: DOMRect;
  onClose: () => void;
}

/**
 * The ⋮ menu beside the swatch panel's Inactive Colors heading: commands that
 * change which of the element's form factor's colors are active in the build,
 * all at once. Each acts only on that form factor — the colors the panel is
 * showing — and leaves every other form factor's colors as they are.
 *
 * Positioned as DominoSwatchMenu is, with `position: fixed`, for the same
 * reason: the sidebar clips anything absolutely positioned inside it.
 */
export default function InactiveColorsMenu({
  formFactor,
  hasInactiveColors,
  hasActiveColors,
  anchor,
  onClose,
}: Props) {
  const setAllColorsActive = useStore((s) => s.setAllColorsActive);
  const activateOnlyColorsInUse = useStore((s) => s.activateOnlyColorsInUse);
  const { menuRef, menuPosition } = useMenuPosition(anchor);

  // Runs the command, then closes the menu.
  const run = (action: () => void) => () => {
    action();
    onClose();
  };

  return (
    <>
      <div className={styles.backdrop} onClick={onClose} />
      <div ref={menuRef} className={styles.menu} style={menuPosition} role="menu">
        <button
          className={styles.item}
          role="menuitem"
          disabled={!hasInactiveColors}
          onClick={run(() => setAllColorsActive(formFactor, true))}
        >
          Activate All
        </button>
        <button
          className={styles.item}
          role="menuitem"
          disabled={!hasActiveColors}
          onClick={run(() => setAllColorsActive(formFactor, false))}
        >
          Deactivate All
        </button>
        {/* Always offered: knowing whether it would change anything means
            reading every domino in the build, which is not worth doing on
            every render just to grey out one item. */}
        <button className={styles.item} role="menuitem" onClick={run(() => activateOnlyColorsInUse(formFactor))}>
          Activate Only In Use
        </button>
      </div>
    </>
  );
}
