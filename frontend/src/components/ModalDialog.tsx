import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";

import styles from "./ModalDialog.module.css";

interface Props {
  /** A heading shown across the top. Also the dialog's spoken name. */
  title?: string;
  /**
   * The dialog's spoken name when there is no `title` — screen readers announce
   * a dialog by a text name, so a dialog whose content isn't plain text needs one.
   */
  label?: string;
  /**
   * How roomy the dialog is. "wide" is for content that runs longer than a
   * sentence or two, which is unreadable at the default width. "extraWide" is
   * for a table — an import's list of colors, a row each with several columns —
   * and for the inventory upload's summary, whose list of adjusted values has
   * long lines.
   */
  width?: "normal" | "wide" | "extraWide";
  /** Extra class for the dialog box itself, e.g. a fixed height. */
  className?: string;
  /** What Escape and a click on the dimmed page do: always the harmless way out. */
  onDismiss: () => void;
  /** Shown under the title and kept in place while the body scrolls (a wizard's steps). */
  header?: ReactNode;
  /** The dialog's content, which scrolls when it is too tall. */
  children: ReactNode;
  /** The dialog's buttons, laid out in a row along the bottom. */
  footer: ReactNode;
}

/**
 * The shell every modal dialog in the app is built on: ConfirmDialog for a
 * question or a message, WizardDialog for a task in steps. It holds the parts
 * that must be the same in every one and are easy to get subtly wrong, so they
 * are written once:
 * - the scrim, which dims the whole page, the canvas included;
 * - keeping every key from the page's own keyboard handlers (below);
 * - Escape and a click on the scrim both dismissing it.
 *
 * It knows nothing about which buttons a dialog has; those come in as `footer`.
 * A new kind of modal is built on this, never with its own copy of the above.
 *
 * It is owned by whoever raises it (local state, mounted inline) rather than by
 * the store: unlike the properties dialog there is no shared editing session
 * behind it. It is a genuine modal, unlike PropertiesDialog: nothing behind it
 * stays interactive.
 */
export default function ModalDialog({
  title,
  label,
  width = "normal",
  className,
  onDismiss,
  header,
  children,
  footer,
}: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);

  // Keeps *every* keydown from the page's own keyboard handlers, not just
  // Escape: the window listeners behind this (DominoColoringTool's Delete, its
  // colour shortcuts, and BuildDesignerScreen's Ctrl chords) would otherwise
  // keep editing the very thing the dialog is about.
  //
  // It is done in two places. A key pressed with the focus outside the dialog
  // is stopped here, in the capture phase — the first moment the browser
  // hands the event to anything — before it gets near a handler. A key pressed
  // inside the dialog is let through, so the dialog's own controls (the import
  // dialog's swatch dropdowns) can answer it first, and is stopped as it
  // leaves the dialog by `onKeyDown` below.
  //
  // stopPropagation doesn't disturb the dialog's own keyboard use either way —
  // Tab moves focus and Enter/Space activate the focused button through default
  // actions, which only preventDefault would suppress, and that is applied to
  // Escape only.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (dialogRef.current?.contains(e.target as Node)) return;
      e.stopPropagation();
      if (e.key !== "Escape") return;
      e.preventDefault();
      onDismiss();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onDismiss]);

  const dialogClassNames = [styles.dialog, width !== "normal" && styles[width], className]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      <div className={styles.scrim} onClick={onDismiss} />
      <div
        ref={dialogRef}
        className={dialogClassNames}
        role="alertdialog"
        aria-modal="true"
        aria-label={title ?? label}
        // A key pressed inside the dialog, on its way out: anything one of the
        // dialog's own controls didn't stop goes no further than this, and
        // Escape dismisses. (React's stopPropagation stops the browser's event
        // too, so the window's listeners never see it.)
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key !== "Escape") return;
          e.preventDefault();
          onDismiss();
        }}
      >
        {title !== undefined && <h2 className={styles.title}>{title}</h2>}
        {header}
        <div className={styles.body}>{children}</div>
        <div className={styles.footer}>{footer}</div>
      </div>
    </>
  );
}

interface ModalButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** The filled, accented look, for the dialog's action button. */
  primary?: boolean;
}

/**
 * A button in a modal dialog's footer, in the dialogs' shared look.
 *
 * Every dialog lays its buttons out the same way: the action first and filled
 * (`primary`), then the way out, plain. In a question the way out also takes
 * the keyboard focus, so a reflexive Enter never does the action. A dialog with
 * only one button makes that one primary.
 */
export function ModalButton({ primary = false, className, ...buttonProps }: ModalButtonProps) {
  const classNames = [styles.button, primary && styles.primary, className].filter(Boolean).join(" ");
  return <button {...buttonProps} className={classNames} />;
}
