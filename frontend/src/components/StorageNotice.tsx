import { useStore } from "../store";
import styles from "./StorageNotice.module.css";

/**
 * A strip under the title bar saying that work isn't being saved, for as long
 * as that is true: the browser wouldn't open its storage at all, or the last
 * save failed. Nothing shows while saving works.
 */
export default function StorageNotice() {
  const storageAvailable = useStore((s) => s.storageAvailable);
  const saveProblem = useStore((s) => s.saveProblem);

  let message: string | null = null;
  if (!storageAvailable) {
    message =
      "This browser isn't letting Domino Designer save. Your work will be lost when this tab " +
      "closes; use Export on the build's menu to keep a copy.";
  } else if (saveProblem === "storageFull") {
    message =
      "Your latest changes couldn't be saved: the browser's storage for this site is full. " +
      "Export this build to keep a copy, and delete builds you no longer need.";
  } else if (saveProblem === "saveFailed") {
    message =
      "Your latest changes couldn't be saved. They will be tried again with your next change; " +
      "use Export on the build's menu to keep a copy meanwhile.";
  }
  if (!message) return null;

  return (
    <div className={styles.notice} role="alert">
      {message}
    </div>
  );
}
