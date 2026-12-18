import styles from "./NewerDatabaseVersion.module.css";

const DEVELOPER_LINK = "https://mddomino.org";

/**
 * Shown instead of the app when the browser's database was left at a higher
 * version than this release supports (database.ts's openDatabase), which only
 * a later release of the app could have done. The app doesn't run at all:
 * nothing it read could be trusted, and anything it saved could damage the
 * user's stored builds. The database itself is left untouched.
 */
export default function NewerDatabaseVersion() {
  return (
    <div className={styles.page}>
      <div className={styles.message}>
        <h1 className={styles.title}>Domino Designer can't open your saved builds</h1>
        <p>
          The storage database being used for your builds is later than the one supported by the
          application, so continuing would be unsafe. This should never happen. We recommend
          contacting the developer of this application (go to{" "}
          <a className={styles.link} href={DEVELOPER_LINK} target="_blank" rel="noopener noreferrer">
            {DEVELOPER_LINK}
          </a>
          ) to see what to do. Fingers crossed that they already have a solution to your problem.
        </p>
      </div>
    </div>
  );
}
