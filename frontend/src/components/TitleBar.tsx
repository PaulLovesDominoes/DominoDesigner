import { RiHome4Line, RiMenuLine, RiQuestionLine } from "@remixicon/react";

import { useStore } from "../store";
import { leaveBuildDesigner } from "../build-designer/build-model/storage/openBuild";
import HamburgerMenu from "./HamburgerMenu";
import HelpPanel from "./HelpPanel";
import Toolbar from "../build-designer/toolbar/Toolbar";
import StructureToolbar from "../structure-designer/StructureToolbar";
import type { ScreenId } from "../types";
import styles from "./TitleBar.module.css";
import logo from "../assets/logo-small.png";

/**
 * The name shown after the Home button, as "⌂ / Domino Inventory", on screens
 * that have no toolbar of their own to say where you are. A screen missing
 * from here shows no name.
 */
const SCREEN_TITLES: Partial<Record<ScreenId, string>> = {
  dominoInventory: "Domino Inventory",
};

export default function TitleBar() {
  const toggleMenu = useStore((s) => s.toggleMenu);
  const toggleHelp = useStore((s) => s.toggleHelp);
  const screen = useStore((s) => s.screen);
  const setScreen = useStore((s) => s.setScreen);
  const coloringDominoes = useStore((s) => s.activeTool === "colorDominoes");
  const screenTitle = SCREEN_TITLES[screen];

  return (
    <header className={styles.bar}>
      {/* At least --sidebar-width wide, so .toolbarSection's left edge lines up
          with the canvas area's left edge below it (Sidebar occupies the
          same width on that row). */}
      <div className={styles.brand}>
        <div className={styles.logo}>
          <div className={styles.logoPlaceholder}>
            <img src={logo} alt="Domino Designer logo" title="Domino Designer" />
          </div>
        </div>

        {/* Back to the Home page. Every screen is entered from Home and left
            by this button; leaving the Build Designer saves whatever is waiting
            first. Always shown, so the bar doesn't shift between screens:
            disabled on Home itself, and while coloring dominoes, which is left
            with Done or Cancel. */}
        <button
          className={styles.iconButton}
          disabled={screen === "home" || coloringDominoes}
          onClick={() => {
            if (screen === "buildDesigner") void leaveBuildDesigner();
            else setScreen("home");
          }}
          title="Home"
          aria-label="Home"
        >
          <RiHome4Line size={22} />
        </button>

        {screenTitle && (
          <span className={styles.screenTitle}>
            <span className={styles.screenTitleSeparator} aria-hidden="true">
              /
            </span>
            {screenTitle}
          </span>
        )}
      </div>

      <div className={styles.toolbarSection}>
        {/* Only ever one toolbar at a time. The Designer's renders null on the
            other screens through its own screen gate. Help stays put via its
            own margin-left: auto below, which is what keeps it and the menu
            flush-right even when no toolbar is showing. */}
        {screen === "structureDesigner" ? <StructureToolbar /> : <Toolbar />}

        <button
          className={`${styles.iconButton} ${styles.helpButton}`}
          onClick={toggleHelp}
          title="Open help"
          aria-label="Open help"
        >
          <RiQuestionLine size={22} />
        </button>

        <HelpPanel />

        <button className={styles.iconButton} onClick={toggleMenu} title="Open menu" aria-label="Open menu">
          <RiMenuLine size={22} />
        </button>

        <HamburgerMenu />
      </div>
    </header>
  );
}
