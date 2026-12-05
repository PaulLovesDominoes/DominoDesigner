import { useState } from "react";

import { useStore } from "../store";
import {
  createEmptyBuildModel,
  type BuildModel,
} from "../build-designer/build-model/object-model";
import { getDominoColorStorage } from "../build-designer/object-types/registry";
import type { DominoColorsByCell } from "../build-designer/dominoes/colorMemory";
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
 * TEMPORARY, for the dev Reload item only, until Reload goes through a real
 * file instead. Sends every element's colors out as color runs and back in,
 * the way saving and loading a file will — so a Reload exercises each type's
 * `dominoColorStorage`, and follows the saving rule that colors remembered
 * for dominoes cut off by a shrink are dropped.
 *
 * It also checks, on the console, the two promises the runs make: reading the
 * rebuilt map gives the same runs again, and every color it holds matches the
 * original's.
 */
function passColorsThroughRuns(design: BuildModel): BuildModel {
  const dominoColors: BuildModel["dominoColors"] = {};
  for (const [id, original] of Object.entries(design.dominoColors)) {
    const storage = getDominoColorStorage(design.ddObjects[id]);
    if (!storage) {
      dominoColors[id] = original;
      continue;
    }

    // A run written as text, e.g. "0:-3 7,7,12" — copied out, since the arrays
    // readColorRuns hands over are refilled for the next run.
    const describeRun = (dimensionsIndex: Int32Array, colors: Uint32Array, count: number) =>
      `${dimensionsIndex.join(":")} ${colors.subarray(0, count).join(",")}`;

    const rebuilt: DominoColorsByCell = new Map();
    const runsRead: string[] = [];
    storage.readColorRuns(original, (dimensionsIndex, colors, count) => {
      runsRead.push(describeRun(dimensionsIndex, colors, count));
      storage.writeColorRun(rebuilt, dimensionsIndex, colors, count);
    });

    const runsReadAgain: string[] = [];
    storage.readColorRuns(rebuilt, (dimensionsIndex, colors, count) => {
      runsReadAgain.push(describeRun(dimensionsIndex, colors, count));
    });
    const runsDiffer = runsRead.some((run, i) => run !== runsReadAgain[i]);
    const colorsDiffer = [...rebuilt].some(([cellId, colorId]) => original.get(cellId) !== colorId);
    if (runsDiffer || runsRead.length !== runsReadAgain.length || colorsDiffer) {
      console.error(`${id}: color runs did not survive a round trip`, { runsRead, runsReadAgain });
    }
    console.info(
      `${id}: ${runsRead.length} runs [${storage.dimensionNames.join(", ")}], ` +
        `${rebuilt.size} of ${original.size} remembered colors kept. ` +
        `Runs start at ${runsRead.map((run) => run.split(" ")[0]).join("  ")}`,
    );

    dominoColors[id] = rebuilt;
  }
  return { ...design, dominoColors };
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
                reads the design out and loads it straight back in, its colors
                sent through color runs on the way: everything a saved file
                would keep should survive it, and nothing about the view. */}
            {import.meta.env.DEV && (
              <>
                <hr className={styles.separator} />
                <button
                  className={styles.item}
                  onClick={() => {
                    loadBuildModel(passColorsThroughRuns(readBuildModel()));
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
