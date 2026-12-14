import { useLayoutEffect, useRef, useState } from "react";

/**
 * Where to put a popup menu hanging below the button at `anchor` (that button's
 * on-screen rectangle), kept on screen: nudged left away from the viewport's
 * right edge, and flipped above the button when there is no room below.
 *
 * Returns a ref to attach to the menu's element, so its size can be measured,
 * and the `left`/`top` to give it as `position: fixed` coordinates. The first
 * render uses the unadjusted spot; a layout effect (which runs after React has
 * put the menu on the page but before the browser paints it) measures the menu
 * and moves it, so the unadjusted spot is never seen.
 */
export function useMenuPosition(anchor: DOMRect) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPosition, setMenuPosition] = useState({ left: anchor.left, top: anchor.bottom + 4 });

  useLayoutEffect(() => {
    const menuRect = menuRef.current?.getBoundingClientRect();
    if (!menuRect) return;

    const left = Math.min(anchor.left, window.innerWidth - menuRect.width - 8);
    const top =
      anchor.bottom + 4 + menuRect.height > window.innerHeight
        ? anchor.top - menuRect.height - 4
        : anchor.bottom + 4;

    // Only a real change makes a new object, so this can't re-render forever.
    setMenuPosition((previous) => (previous.left === left && previous.top === top ? previous : { left, top }));
  }, [anchor]);

  return { menuRef, menuPosition };
}
