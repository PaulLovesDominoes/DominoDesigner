import type { ReactNode } from "react";

import ModalDialog, { ModalButton } from "./ModalDialog";
import styles from "./ConfirmDialog.module.css";

interface Props {
  /**
   * What the dialog says. Usually a plain string; it may be richer content
   * (the About box's links) — in which case pass `label` too, since screen
   * readers announce the dialog by a text name and only a string can be one.
   */
  message: ReactNode;
  /** The dialog's spoken name, when `message` is not plain text. */
  label?: string;
  /**
   * Label for the destructive/affirmative action. Leave it out — along with
   * onConfirm — for a dialog that only has something to say; see below.
   */
  confirmLabel?: string;
  /** Label for backing out — also what Escape and a scrim click do. */
  cancelLabel: string;
  onConfirm?: () => void;
  onCancel: () => void;
  /** How roomy the dialog is; see ModalDialog's `width`. */
  width?: "normal" | "wide" | "extraWide";
}

/**
 * A modal yes/no prompt, built on ModalDialog, which supplies the scrim, the
 * keyboard capture and dismissal.
 *
 * The confirm button comes first and is the filled one; Cancel follows, plain
 * (see ModalButton). Escape and a scrim click both map to
 * onCancel — always the non-destructive direction, so a reflexive dismissal can
 * never be the one that throws work away. Cancel has the keyboard focus for the
 * same reason, so Enter backs out too.
 *
 * **Omit confirmLabel/onConfirm and it becomes an acknowledge-only dialog** —
 * one button, filled, which does what Escape and the scrim already did — so
 * there is not a near-identical second component for telling the user
 * something. The dismissing button is `onCancel` in both shapes, so nothing
 * about the keyboard or the scrim changes.
 */
export default function ConfirmDialog({
  message,
  label,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  width = "normal",
}: Props) {
  const asksAQuestion = confirmLabel !== undefined && onConfirm !== undefined;
  return (
    <ModalDialog
      label={typeof message === "string" ? message : label}
      width={width}
      onDismiss={onCancel}
      footer={
        <>
          {asksAQuestion && (
            <ModalButton primary onClick={onConfirm}>
              {confirmLabel}
            </ModalButton>
          )}
          {/* Alone, it is the dialog's one button, so it takes the filled look. */}
          <ModalButton primary={!asksAQuestion} onClick={onCancel} autoFocus>
            {cancelLabel}
          </ModalButton>
        </>
      }
    >
      <div className={styles.message}>{message}</div>
    </ModalDialog>
  );
}
