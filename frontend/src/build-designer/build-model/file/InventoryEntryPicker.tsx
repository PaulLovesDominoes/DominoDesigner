import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { RiArrowDownSLine } from "@remixicon/react";

import { brandLabel, type InventoryEntry } from "../../../domino-inventory/object-model";
import type { UserChoiceForPaletteColor } from "./matchPalette";
import styles from "./InventoryEntryPicker.module.css";

interface Props {
  /** What the row is set to now: an inventory number, or "new". */
  currentChoice: UserChoiceForPaletteColor;
  /** The inventory entries the user may choose from, nearest color first. */
  selectableInventoryEntries: readonly InventoryEntry[];
  onChoose: (userChoice: UserChoiceForPaletteColor) => void;
  /**
   * Whether "Add to Other Dominoes" heads the list. The import dialog offers it;
   * the Inventory screen's Replace in Builds, which can only pick a color
   * the user already has, does not.
   */
  offerNewColor?: boolean;
}

/** One line of the list: what choosing it sets, and how it looks. */
interface PickerOption {
  userChoice: UserChoiceForPaletteColor;
  /** Null for "Add to Other Dominoes", which has no swatch: the row already shows the file's color. */
  swatchColor: string | null;
  label: string;
}

/**
 * The import dialog's "Becomes" dropdown: a list of inventory entries, each
 * with its color swatch, plus "Add to Other Dominoes" (a new color, from the
 * file's description of it).
 *
 * Its own component rather than the browser's `<select>`, because a `<select>`
 * can only list text — there is no way to put a swatch beside each choice.
 *
 * The open list is placed with `position: fixed` (measured from the button on
 * screen), not inside the table, so the dialog's scrolling message area can't
 * clip it. Anything that would move the button out from under it — a scroll or
 * a window resize — closes it instead.
 */
export default function InventoryEntryPicker({
  currentChoice,
  selectableInventoryEntries,
  onChoose,
  offerNewColor = true,
}: Props) {
  // "Add to Other Dominoes" first, if offered, then the inventory entries in the order given.
  const pickerOptions: PickerOption[] = [
    ...(offerNewColor ? [{ userChoice: "new" as const, swatchColor: null, label: "Add to Other Dominoes" }] : []),
    ...selectableInventoryEntries.map((inventoryEntry) => ({
      userChoice: inventoryEntry.inventoryNumber,
      swatchColor: inventoryEntry.color,
      label: describeInventoryChoice(inventoryEntry),
    })),
  ];
  const currentOptionIndex = Math.max(
    0,
    pickerOptions.findIndex((pickerOption) => pickerOption.userChoice === currentChoice),
  );
  const currentOption = pickerOptions[currentOptionIndex];

  // A prefix unique to this picker, so its options' element ids differ from
  // every other row's.
  const optionIdPrefix = useId();
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Where the open list sits on screen; null while it is closed.
  const [listPosition, setListPosition] = useState<{ left: number; top: number; width: number } | null>(
    null,
  );
  // The option the arrow keys have moved to, which Enter chooses.
  const [highlightedIndex, setHighlightedIndex] = useState(currentOptionIndex);
  const isOpen = listPosition !== null;

  const openList = () => {
    const buttonRect = triggerButtonRef.current?.getBoundingClientRect();
    if (!buttonRect) return;
    setHighlightedIndex(currentOptionIndex);
    setListPosition({ left: buttonRect.left, top: buttonRect.bottom + 2, width: buttonRect.width });
  };

  // Closing hands the focus back to the button, so the keyboard user carries
  // on from where they were.
  const closeList = () => {
    setListPosition(null);
    triggerButtonRef.current?.focus();
  };

  const choose = (optionIndex: number) => {
    onChoose(pickerOptions[optionIndex].userChoice);
    closeList();
  };

  // Once open: flip the list above the button if it would run off the bottom
  // of the window, then give it the focus so the arrow keys reach it. A layout
  // effect runs after React has put the list on the page but before the
  // browser paints it, so the list never shows in the wrong place first.
  useLayoutEffect(() => {
    if (!isOpen || !listRef.current) return;
    const listRect = listRef.current.getBoundingClientRect();
    const buttonRect = triggerButtonRef.current?.getBoundingClientRect();
    if (buttonRect && listRect.bottom > window.innerHeight - 8) {
      const topAboveButton = Math.max(8, buttonRect.top - 2 - listRect.height);
      setListPosition((position) =>
        position && position.top !== topAboveButton ? { ...position, top: topAboveButton } : position,
      );
    }
    listRef.current.focus();
  }, [isOpen]);

  // While open, a scroll anywhere (the dialog's list, most likely) or a resize
  // closes it, since the list would otherwise be left floating away from its
  // button. Listened for in the capture phase because a scroll event doesn't
  // bubble up from the element that scrolled — capturing sees it on its way
  // down instead. A scroll of the open list itself is left alone.
  useEffect(() => {
    if (!isOpen) return;
    const closeOnScroll = (scrollEvent: Event) => {
      if (scrollEvent.target === listRef.current) return;
      setListPosition(null);
    };
    const closeOnResize = () => setListPosition(null);
    window.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", closeOnResize);
    return () => {
      window.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", closeOnResize);
    };
  }, [isOpen]);

  // Keeps the highlighted option in view as the arrow keys move through a long list.
  useEffect(() => {
    if (!isOpen) return;
    listRef.current?.children[highlightedIndex]?.scrollIntoView({ block: "nearest" });
  }, [isOpen, highlightedIndex]);

  const onListKeyDown = (keyboardEvent: KeyboardEvent<HTMLDivElement>) => {
    const lastIndex = pickerOptions.length - 1;
    if (keyboardEvent.key === "ArrowDown") {
      setHighlightedIndex((index) => Math.min(lastIndex, index + 1));
    } else if (keyboardEvent.key === "ArrowUp") {
      setHighlightedIndex((index) => Math.max(0, index - 1));
    } else if (keyboardEvent.key === "Home") {
      setHighlightedIndex(0);
    } else if (keyboardEvent.key === "End") {
      setHighlightedIndex(lastIndex);
    } else if (keyboardEvent.key === "Enter" || keyboardEvent.key === " ") {
      choose(highlightedIndex);
    } else if (keyboardEvent.key === "Escape") {
      // Closes only the list. Stopped here so the dialog around it doesn't
      // also take the Escape as "cancel the import".
      keyboardEvent.stopPropagation();
      closeList();
    } else if (keyboardEvent.key === "Tab") {
      setListPosition(null);
      return;
    } else {
      return;
    }
    keyboardEvent.preventDefault();
  };

  return (
    <>
      <button
        ref={triggerButtonRef}
        type="button"
        className={styles.trigger}
        onClick={() => (isOpen ? closeList() : openList())}
        onKeyDown={(keyboardEvent) => {
          if (keyboardEvent.key !== "ArrowDown" && keyboardEvent.key !== "ArrowUp") return;
          keyboardEvent.preventDefault();
          openList();
        }}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        {currentOption.swatchColor && (
          <span className={styles.swatch} style={{ background: currentOption.swatchColor }} />
        )}
        <span className={styles.label}>{currentOption.label}</span>
        <RiArrowDownSLine size={16} className={styles.chevron} />
      </button>

      {listPosition && (
        <>
          {/* Catches a click anywhere else, closing the list without the
              click reaching the dialog — or its scrim — underneath. */}
          <div className={styles.backdrop} onClick={() => setListPosition(null)} />
          <div
            ref={listRef}
            className={styles.list}
            style={{ left: listPosition.left, top: listPosition.top, minWidth: listPosition.width }}
            role="listbox"
            tabIndex={-1}
            aria-activedescendant={`${optionIdPrefix}-option-${highlightedIndex}`}
            onKeyDown={onListKeyDown}
          >
            {/* One line per choice, each with its swatch. */}
            {pickerOptions.map((pickerOption, optionIndex) => (
              <div
                key={String(pickerOption.userChoice)}
                id={`${optionIdPrefix}-option-${optionIndex}`}
                className={[
                  styles.option,
                  optionIndex === highlightedIndex ? styles.highlighted : "",
                  optionIndex === currentOptionIndex ? styles.current : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                role="option"
                aria-selected={optionIndex === currentOptionIndex}
                onMouseEnter={() => setHighlightedIndex(optionIndex)}
                onClick={() => choose(optionIndex)}
              >
                {pickerOption.swatchColor && (
                  <span className={styles.swatch} style={{ background: pickerOption.swatchColor }} />
                )}
                <span className={styles.label}>{pickerOption.label}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** How an inventory entry is listed: its name and brand, and whether it is one of the Other Dominoes. */
function describeInventoryChoice(inventoryEntry: InventoryEntry): string {
  const otherDominoesNote = inventoryEntry.inOtherDominoes ? " — Other Dominoes" : "";
  return `${inventoryEntry.colorName} (${brandLabel(inventoryEntry.brand)})${otherDominoesNote}`;
}
