import { useState } from "react";

import { useStore } from "../store";
import { createEmptyBuildModel } from "../build-designer/build-model/object-model";
import { STRUCTURE_DESIGNER_ENABLED } from "../structure-designer/enabled";
import type { ScreenId } from "../types";
import AboutDialog from "./AboutDialog";
import styles from "./HamburgerMenu.module.css";

interface MenuItem {
  id: ScreenId;
  label: string;
  /**
   * Leave out for a screen that is always available. Set false to keep a
   * screen out of the menu — how a screen still being built is hidden from a
   * published version of the app.
   */
  enabled?: boolean;
}

// Menu entries. Add a screen by adding an item here and registering the
// component in SCREENS (App.tsx).
const MENU_ITEMS: MenuItem[] = [
  { id: "dominoInventory", label: "Domino Inventory" },
  { id: "buildDesigner", label: "Build Designer" },
  {
    id: "structureDesigner",
    label: "Structure Designer",
    enabled: STRUCTURE_DESIGNER_ENABLED,
  },
];

export default function HamburgerMenu() {
  const menuOpen = useStore((s) => s.menuOpen);
  const screen = useStore((s) => s.screen);
  const setScreen = useStore((s) => s.setScreen);
  const closeMenu = useStore((s) => s.closeMenu);
  const loadBuildModel = useStore((s) => s.loadBuildModel);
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
            {MENU_ITEMS.filter((item) => item.enabled !== false).map((item) => (
              <button
                key={item.id}
                className={
                  item.id === screen ? `${styles.item} ${styles.active}` : styles.item
                }
                onClick={() => {
                  setScreen(item.id);
                  closeMenu();
                }}
              >
                {item.label}
              </button>
            ))}
            <hr className={styles.separator} />
            <button
              className={styles.item}
              onClick={() => {
                setAboutOpen(true);
                closeMenu();
              }}
            >
              About
            </button>
            {/* A developer convenience. Only `npm run dev` sets
                import.meta.env.DEV, so a production build — and so the deployed
                site — leaves this out entirely. */}
            {import.meta.env.DEV && (
              <>
                <hr className={styles.separator} />
                <button
                  className={styles.item}
                  onClick={() => {
                    loadBuildModel(createEmptyBuildModel());
                    closeMenu();
                  }}
                >
                  New design (dev)
                </button>
              </>
            )}
          </nav>
        </>
      )}
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
    </>
  );
}
