import { useState } from "react";

import { useStore } from "../store";
import AboutDialog from "./AboutDialog";
import styles from "./HamburgerMenu.module.css";

/**
 * The menu behind the title bar's ☰ button. It lists no screens: every screen
 * is reached from the Home page, and the title bar's Home button leads back to
 * it (TitleBar.tsx).
 */
export default function HamburgerMenu() {
  const menuOpen = useStore((s) => s.menuOpen);
  const closeMenu = useStore((s) => s.closeMenu);
  // Local rather than in the store: nothing else needs to know the About box
  // is open. It is rendered outside the `menuOpen` check below, because
  // choosing About closes the menu and the box has to outlive it.
  const [aboutOpen, setAboutOpen] = useState(false);

  return (
    <>
      {menuOpen && (
        <>
          <div className={styles.backdrop} onClick={closeMenu} />
          <nav className={styles.menu}>
            <button
              className={styles.item}
              onClick={() => {
                setAboutOpen(true);
                closeMenu();
              }}
            >
              About
            </button>
          </nav>
        </>
      )}
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
    </>
  );
}
