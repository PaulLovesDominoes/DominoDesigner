import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";

import { parseNumber, sanitizeNumber } from "../components/PropertyFields";
import { parseHexColor } from "../utils/color";
import styles from "./TableCells.module.css";

/**
 * Bare per-column cell editors for the Domino Inventory table. These reuse the
 * draft/resync/blur-snap logic and sanitize/parse helpers from
 * components/PropertyFields.tsx, but drop its FieldLabel+.field dialog-row
 * wrapper — a <td> is the layout slot here instead.
 */

/**
 * Enter and Escape in a typed cell, the way a spreadsheet treats them:
 *
 * - **Enter** keeps what was typed and leaves the cell focused with its text
 *   selected, so Tab moves straight on to the next cell.
 * - **Escape after typing** puts back the value the cell had when it was
 *   focused (or at the last Enter), and likewise leaves it focused and selected.
 * - **Escape with nothing typed** is left alone here, so it carries on up to
 *   the table, which takes the focus out of the table (see InventoryTable).
 *
 * The cells write to the store as the user types, so keeping what was typed
 * needs no write of its own; only Escape writes, to put the old value back.
 * `showValue` sets the text on screen, for a cell that keeps a draft of its own
 * (a half-typed number or hex code) rather than showing the stored value.
 */
function useEnterAndEscapeKeys<T>(
  value: T,
  onChange: (value: T) => void,
  showValue?: (value: T) => void,
) {
  // The value Escape goes back to.
  const valueBeforeTyping = useRef(value);
  // Whether anything has been typed since focusing or the last Enter — which is
  // what decides whether Escape undoes the typing or leaves the table.
  const typedSinceLastCommit = useRef(false);

  const startAfresh = (committedValue: T, input: HTMLInputElement) => {
    valueBeforeTyping.current = committedValue;
    typedSinceLastCommit.current = false;
    showValue?.(committedValue);
    input.select();
  };

  return {
    /** Call from the cell's own onChange. */
    noteTyping: () => {
      typedSinceLastCommit.current = true;
    },
    inputProps: {
      onFocus: () => {
        valueBeforeTyping.current = value;
        typedSinceLastCommit.current = false;
      },
      onKeyDown: (keyEvent: KeyboardEvent<HTMLInputElement>) => {
        // Enter also confirms a character being composed with an input method
        // (for example Japanese kana to kanji); that Enter isn't ours.
        if (keyEvent.nativeEvent.isComposing) return;

        if (keyEvent.key === "Enter") {
          keyEvent.preventDefault();
          // The stored value, not the draft: a half-typed number snaps to the
          // last whole one that reached the store, as it would on leaving the cell.
          startAfresh(value, keyEvent.currentTarget);
        } else if (keyEvent.key === "Escape" && typedSinceLastCommit.current) {
          // preventDefault is what tells the table this Escape has been used.
          keyEvent.preventDefault();
          if (value !== valueBeforeTyping.current) onChange(valueBeforeTyping.current);
          startAfresh(valueBeforeTyping.current, keyEvent.currentTarget);
        }
      },
    },
  };
}

export function TextCell({
  value,
  onChange,
  disabled = false,
  maxLength,
  truncate = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  maxLength?: number;
  truncate?: boolean;
}) {
  const keys = useEnterAndEscapeKeys(value, onChange);

  return (
    <input
      type="text"
      className={truncate ? `${styles.cellInput} ${styles.truncate}` : styles.cellInput}
      value={value}
      maxLength={maxLength}
      disabled={disabled}
      onChange={(e) => {
        keys.noteTyping();
        onChange(e.target.value);
      }}
      {...keys.inputProps}
    />
  );
}

export function NumberCell({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  // Same draft/resync/blur-snap shape as PropertyFields' NumberField, minus
  // FieldLabel: an external change (e.g. undo, or a value that hasn't caught
  // up yet) must not clobber a value mid-edit.
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft((d) => (parseNumber(d, false) === value ? d : String(value)));
  }, [value]);

  const keys = useEnterAndEscapeKeys(value, onChange, (shownValue) => setDraft(String(shownValue)));

  const change = (e: ChangeEvent<HTMLInputElement>) => {
    keys.noteTyping();
    const text = sanitizeNumber(e.target.value, false);
    setDraft(text);

    const parsed = parseNumber(text, false);
    if (!Number.isNaN(parsed) && parsed >= 0) onChange(parsed);
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      className={styles.cellInput}
      value={draft}
      disabled={disabled}
      onChange={change}
      onBlur={() => setDraft(String(value))}
      {...keys.inputProps}
    />
  );
}

/**
 * A dropdown over stored ids, showing each one's display name. The inventory
 * stores `dd:` ids (`"dd:plastic"`) while the user reads names (`"Plastic"`),
 * so `labelOf` translates on the way out and the `<option>` values stay ids.
 */
export function SelectCell<T extends string>({
  value,
  options,
  labelOf,
  onChange,
  disabled = false,
  title,
}: {
  value: T;
  options: readonly T[];
  labelOf: (option: T) => string;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** Tooltip text, e.g. why the dropdown is switched off. */
  title?: string;
}) {
  return (
    <select
      className={styles.cellSelect}
      value={value}
      disabled={disabled}
      title={title}
      onChange={(e) => onChange(e.target.value as T)}
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {labelOf(o)}
        </option>
      ))}
    </select>
  );
}

/**
 * A value that can't be edited here, shown as plain text lined up with the
 * editable cells around it, with a tooltip saying why.
 */
export function ReadOnlyCell({ text, title }: { text: string; title: string }) {
  return (
    <span className={styles.readOnlyCell} title={title}>
      {text}
    </span>
  );
}

export function ColorCell({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  // Same draft treatment as PropertyFields' ColorField, minus FieldLabel.
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft((d) => (d.toLowerCase() === value.toLowerCase() ? d : value));
  }, [value]);

  // The keys belong to the hex box only; the swatch beside it opens the
  // browser's own color picker, which handles its keys itself.
  const keys = useEnterAndEscapeKeys(value, onChange, setDraft);

  // Six digits are a colour, with or without the "#" in front.
  const typeHex = (e: ChangeEvent<HTMLInputElement>) => {
    keys.noteTyping();
    const next = e.target.value;
    setDraft(next);
    const typedColor = parseHexColor(next, { allowShorthand: false });
    if (typedColor !== null) onChange(typedColor);
  };

  return (
    <div className={styles.colorCell}>
      <input
        type="text"
        className={styles.hexInput}
        value={draft}
        disabled={disabled}
        onChange={typeHex}
        onBlur={() => setDraft(value)}
        {...keys.inputProps}
        aria-label="Color hex value"
      />
      <input
        type="color"
        className={styles.swatch}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value.toLowerCase())}
      />
    </div>
  );
}
