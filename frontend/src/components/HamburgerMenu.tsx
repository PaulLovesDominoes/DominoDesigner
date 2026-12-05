import { useState } from "react";

import { useStore } from "../store";
import {
  createEmptyBuildModel,
  type BuildModel,
} from "../build-designer/build-model/object-model";
import { BuildFileError } from "../build-designer/build-model/file/buildModelJson";
import { writeBuildModelJson } from "../build-designer/build-model/file/writeBuildModelJson";
import {
  readBuildModelJson,
  toInventoryNumbers,
} from "../build-designer/build-model/file/readBuildModelJson";
import { hexForJson } from "../build-designer/build-model/file/readPropertyFields";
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

/**
 * TEMPORARY, for the dev Reload item only, until step 7's Export and Import
 * replace it. Sends the design on screen through real JSON text and back — the
 * way saving and opening a file will, short of the file itself — and loads the
 * result, or leaves the design untouched if reading it fails.
 *
 * Palette numbers are matched to the inventory the trivial way: each to the
 * same inventory number, provided that entry still has the same hex and form
 * factor. Step 7 replaces this with the real matching rule (spec §11).
 *
 * Logs the JSON structure (expandable in the browser's developer tools), its
 * size, any palette numbers that didn't match, and any BuildFileError.
 */
function reloadThroughJson(
  readBuildModel: () => BuildModel,
  loadBuildModel: (buildModel: BuildModel) => void,
) {
  const { inventoryEntries } = useStore.getState();
  const written = writeBuildModelJson(readBuildModel(), inventoryEntries);
  const text = JSON.stringify(written);
  console.info(
    `Build model JSON: ${new TextEncoder().encode(text).length} bytes before compression`,
    written,
  );

  try {
    const read = readBuildModelJson(JSON.parse(text));

    const inventoryByNumber = new Map(inventoryEntries.map((entry) => [entry.numericId, entry]));
    const paletteToInventory = new Map<number, number>();
    const unmatched: number[] = [];
    for (const [paletteNumber, paletteEntry] of read.palette) {
      const inventoryEntry = inventoryByNumber.get(paletteNumber);
      if (
        inventoryEntry &&
        hexForJson(inventoryEntry.color) === paletteEntry.hex &&
        inventoryEntry.formFactor === paletteEntry.formFactor
      ) {
        paletteToInventory.set(paletteNumber, paletteNumber);
      } else {
        unmatched.push(paletteNumber);
      }
    }
    if (unmatched.length > 0) {
      console.warn("Palette numbers with no matching inventory color (loaded as unassigned):", unmatched);
    }

    loadBuildModel(toInventoryNumbers(read, paletteToInventory));
  } catch (error) {
    if (!(error instanceof BuildFileError)) throw error;
    console.error(`BuildFileError: ${error.message}`);
  }
}

export default function HamburgerMenu() {
  const menuOpen = useStore((s) => s.menuOpen);
  const screen = useStore((s) => s.screen);
  const setScreen = useStore((s) => s.setScreen);
  const closeMenu = useStore((s) => s.closeMenu);
  const readBuildModel = useStore((s) => s.readBuildModel);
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
            {/* Not a screen, so not in MENU_ITEMS: it opens a box over whatever
                screen is showing rather than switching to one. The rule sets it
                apart from the screens above. */}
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
            {/* Test hooks for reading and loading a whole design, until real
                commands exist (opening a file, a list of saved designs). Only
                `npm run dev` sets import.meta.env.DEV, so a production build —
                and so the deployed site — leaves these out entirely. Reload
                reads the design out and loads it straight back in, through
                real JSON text on the way: everything a saved file would keep
                should survive it, and nothing about the view. */}
            {import.meta.env.DEV && (
              <>
                <hr className={styles.separator} />
                <button
                  className={styles.item}
                  onClick={() => {
                    reloadThroughJson(readBuildModel, loadBuildModel);
                    closeMenu();
                  }}
                >
                  Reload design (dev)
                </button>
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
