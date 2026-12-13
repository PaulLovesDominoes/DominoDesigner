import ConfirmDialog from "./ConfirmDialog";
import StorageUsage from "../storage/StorageUsage";
import { APP_VERSION } from "../version";
import styles from "./AboutDialog.module.css";

const AUTHOR_NAME = "Paul Nelson";
const AUTHOR_LINK = "https://linktr.ee/PaulLovesDominoes";
const MORE_INFO_LINK = "https://www.mddomino.org/domino-designer";

/** A link that opens in a new tab, so following it never loses the design in this one. */
function ExternalLink({ href, children }: { href: string; children: string }) {
  return (
    <a className={styles.link} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

/**
 * The About box: what this is, which version, who made it, where to read
 * more, and how much browser storage the builds use. Opened from the
 * hamburger menu.
 *
 * The acknowledge-only shape of ConfirmDialog — the app's one modal — with
 * richer content than a plain string, hence `label` for its spoken name.
 */
export default function AboutDialog({ onClose }: { onClose: () => void }) {
  return (
    <ConfirmDialog
      label="About Domino Designer"
      message={
        <div className={styles.about}>
          <div className={styles.title}>Domino Designer</div>
          <div>Version {APP_VERSION}</div>
          <div>
            {AUTHOR_NAME} — <ExternalLink href={AUTHOR_LINK}>Linktree</ExternalLink>
          </div>
          <div>
            See <ExternalLink href={MORE_INFO_LINK}>mddomino.org/domino-designer</ExternalLink> for
            more information.
          </div>
          {/* Here for now; may later get an icon of its own, with a badge when storage runs low. */}
          <StorageUsage />
        </div>
      }
      cancelLabel="Close"
      onCancel={onClose}
    />
  );
}
