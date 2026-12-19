import { useLayoutEffect, useRef, useState } from "react";
import { RiDeleteBinLine, RiPaletteLine, RiPencilLine, type RemixiconComponentType } from "@remixicon/react";

import { useStore } from "../../store";
import type { DDObjectId } from "../object-types/base";
import { getDominoRowCol, isDominoColorable } from "../object-types/registry";
import { useDominoDataStore } from "../dominoes/store";
import { BUILD_PLANS, BUILD_PLAN_LIST } from "../build-plan/registry";
import styles from "./DDObjectMenu.module.css";

/** A command a caller adds to the end of the menu, beyond the DDObject's own. */
export interface DDObjectMenuExtraCommand {
  label: string;
  icon: RemixiconComponentType;
  /** Run straight from the click, so it may open a file picker or start a download. */
  onSelect: () => void;
}

interface Props {
  ddObjectId: DDObjectId;
  /** Bounding rect of the "more" button this menu hangs off. */
  anchor: DOMRect;
  onClose: () => void;
  /** Commands listed last, after a rule — Import and Export. */
  extraCommands?: readonly DDObjectMenuExtraCommand[];
}

/**
 * Actions for one row of the DDObject hierarchy. Follows the HamburgerMenu
 * pattern: a transparent full-screen backdrop catches the outside click, and
 * the menu itself floats above it.
 */
export default function DDObjectMenu({ ddObjectId, anchor, onClose, extraCommands = [] }: Props) {
  const rootId = useStore((s) => s.rootId);
  const removeDDObject = useStore((s) => s.removeDDObject);
  const openProperties = useStore((s) => s.openProperties);
  const openBuildPlan = useStore((s) => s.openBuildPlan);
  const enterDominoColoring = useStore((s) => s.enterDominoColoring);

  // Whether this DDObject can produce a printed build plan at all. A capability
  // test, not a type test: the build plane names no dominoes by row and column
  // and holds none, so it is left out structurally rather than by naming it — and
  // a future element type is included the day it declares the same members.
  const ddObject = useStore((s) => s.ddObjects[ddObjectId]);
  const dominoCount = useDominoDataStore(
    (s) => s.dominoes.get(ddObjectId)?.count ?? 0,
  );
  const canBuildPlan =
    !!ddObject && getDominoRowCol(ddObject) !== undefined && dominoCount > 0;

  // The same capability test the sidebar row's double-click and the canvas pick
  // plane use, so the three ways into domino coloring mode agree on which
  // DDObjects have one.
  const canColorDominoes = !!ddObject && isDominoColorable(ddObject);

  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: anchor.left, top: anchor.bottom + 4 });

  // Keep the menu on screen: nudge it left of the viewport edge and flip it
  // above the button when there is no room below.
  useLayoutEffect(() => {
    const rect = menuRef.current?.getBoundingClientRect();
    if (!rect) return;

    const left = Math.min(anchor.left, window.innerWidth - rect.width - 8);
    const top =
      anchor.bottom + 4 + rect.height > window.innerHeight
        ? anchor.top - rect.height - 4
        : anchor.bottom + 4;

    setPos((p) => (p.left === left && p.top === top ? p : { left, top }));
  }, [anchor]);

  const run = (action: () => void) => () => {
    action();
    onClose();
  };

  return (
    <>
      <div className={styles.backdrop} onClick={onClose} />
      <div ref={menuRef} className={styles.menu} style={pos} role="menu">
        {/* The most used first, and Delete last of the three, away from the
            pointer's first landing place. */}
        {/* The named way into domino coloring mode. Double-clicking the
            element on the canvas does the same thing; this is the one that
            says so. Hidden rather than disabled when the type has no such mode,
            matching the build-plan items below. */}
        {canColorDominoes && (
          <button
            className={styles.item}
            role="menuitem"
            onClick={run(() => enterDominoColoring(ddObjectId))}
          >
            <RiPaletteLine size={16} />
            Color Dominoes
          </button>
        )}
        <button
          className={styles.item}
          role="menuitem"
          onClick={run(() => openProperties(ddObjectId))}
        >
          <RiPencilLine size={16} />
          Properties
        </button>
        {/* The build plane is the root of the hierarchy — there is nothing to
            hold its children, so it can never be deleted. Its menu is the
            build's own (BuildHeader), so the item is left out there rather than
            shown permanently greyed. */}
        {ddObjectId !== rootId && (
          <button
            className={styles.item}
            role="menuitem"
            onClick={run(() => removeDDObject(ddObjectId))}
          >
            <RiDeleteBinLine size={16} />
            Delete
          </button>
        )}
        {/* One item per registered build plan — this menu names none of them, so
            a third document is a folder plus a line in the registry. */}
        {canBuildPlan && <hr className={styles.separator} />}
        {canBuildPlan &&
          BUILD_PLAN_LIST.map((planId) => {
            const plan = BUILD_PLANS[planId];
            const Icon = plan.icon;
            return (
              <button
                key={planId}
                className={styles.item}
                role="menuitem"
                onClick={run(() => openBuildPlan(planId, ddObjectId))}
              >
                <Icon size={16} />
                {plan.menuLabel}
              </button>
            );
          })}
        {extraCommands.length > 0 && <hr className={styles.separator} />}
        {extraCommands.map((extraCommand) => {
          const Icon = extraCommand.icon;
          return (
            <button
              key={extraCommand.label}
              className={styles.item}
              role="menuitem"
              onClick={run(extraCommand.onSelect)}
            >
              <Icon size={16} />
              {extraCommand.label}
            </button>
          );
        })}
      </div>
    </>
  );
}
