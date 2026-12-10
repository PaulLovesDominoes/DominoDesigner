import type { ReactNode } from "react";
import { RiArrowRightSLine } from "@remixicon/react";

import ModalDialog, { ModalButton } from "./ModalDialog";
import styles from "./WizardDialog.module.css";

export interface WizardStep {
  /** The step's name, shown on its tab. */
  label: string;
}

interface Props {
  title: string;
  steps: readonly WizardStep[];
  /** Which step is showing, counted from 0. */
  currentStepIndex: number;
  /**
   * The furthest step the user has reached. Every tab up to it can be clicked
   * to go straight back there; a step beyond it is reached only with Next, so
   * none is skipped.
   */
  furthestStepReached: number;
  /** Go to another step: Back, Next, or a tab. The caller keeps every choice made. */
  onStepChange: (stepIndex: number) => void;
  /** The showing step's content. */
  content: ReactNode;
  /** Holds the user on this step, until something on it is filled in. */
  nextDisabled?: boolean;
  /** The last step's button in place of Next, e.g. "Import Now". */
  finishLabel: string;
  onFinish: () => void;
  /** Also what Escape and a click on the dimmed page do. */
  onCancel: () => void;
  /** How roomy the dialog is; see ModalDialog's `width`. */
  width?: "normal" | "wide" | "extraWide";
}

/**
 * A task done in a few steps, one screen each, built on ModalDialog (which
 * supplies the scrim, the keyboard capture and dismissal).
 *
 * The steps are listed as tabs under the title, the current one marked. Along
 * the bottom: Back (from the second step on), Next — the finish button on the
 * last step — and Cancel. The caller holds which step is showing and every
 * choice made on each, so going Back and forward loses nothing.
 *
 * The dialog keeps one height whichever step is showing, so the buttons don't
 * jump about from step to step.
 */
export default function WizardDialog({
  title,
  steps,
  currentStepIndex,
  furthestStepReached,
  onStepChange,
  content,
  nextDisabled = false,
  finishLabel,
  onFinish,
  onCancel,
  width = "normal",
}: Props) {
  const onLastStep = currentStepIndex === steps.length - 1;

  const stepTabs = (
    <ol className={styles.steps}>
      {/* One tab per step: its number and name, clickable once it has been reached.
          From the second on, an arrow before it shows the steps run in order. */}
      {steps.map((step, stepIndex) => (
        <li key={step.label} className={styles.stepItem}>
          {stepIndex > 0 && <RiArrowRightSLine size={20} className={styles.stepArrow} aria-hidden />}
          <button
            className={stepIndex === currentStepIndex ? `${styles.step} ${styles.currentStep}` : styles.step}
            disabled={stepIndex > furthestStepReached}
            aria-current={stepIndex === currentStepIndex ? "step" : undefined}
            onClick={() => onStepChange(stepIndex)}
          >
            <span className={styles.stepNumber}>{stepIndex + 1}</span>
            {step.label}
          </button>
        </li>
      ))}
    </ol>
  );

  return (
    <ModalDialog
      title={title}
      width={width}
      className={styles.wizard}
      onDismiss={onCancel}
      header={stepTabs}
      footer={
        <>
          {currentStepIndex > 0 && (
            <ModalButton className={styles.back} onClick={() => onStepChange(currentStepIndex - 1)}>
              Back
            </ModalButton>
          )}
          {onLastStep ? (
            <ModalButton primary onClick={onFinish}>
              {finishLabel}
            </ModalButton>
          ) : (
            <ModalButton primary disabled={nextDisabled} onClick={() => onStepChange(currentStepIndex + 1)}>
              Next
            </ModalButton>
          )}
          <ModalButton onClick={onCancel}>Cancel</ModalButton>
        </>
      }
    >
      {content}
    </ModalDialog>
  );
}
