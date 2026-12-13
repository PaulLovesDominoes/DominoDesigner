import styles from "./AnotherTabOpen.module.css";

/**
 * Shown instead of the app when Domino Designer is already open in another tab
 * (singleTab.ts): two tabs would save over each other's work.
 */
export default function AnotherTabOpen() {
  return (
    <div className={styles.page}>
      <div className={styles.message}>
        <h1 className={styles.title}>Domino Designer is already open in another tab</h1>
        <p>
          It can only be open in one tab at a time, so that two tabs never save over each other's
          work. Switch to the other tab, or close it and reload this one.
        </p>
      </div>
    </div>
  );
}
