import { useEffect, useState } from "react";

import styles from "./StorageUsage.module.css";

/** Above this share of the browser's allowance, a warning says storage is filling up. */
const STORAGE_WARNING_FRACTION = 0.8;

/** The reminder to export, shared by the About box and the Home page. */
export const BUILDS_NOT_KEPT_MESSAGE =
  "The browser may clear your builds without warning, so export the ones you can't lose.";

interface StorageFigures {
  usedBytes: number;
  allowedBytes: number;
  /** Whether the browser has promised to keep this site's data rather than clear it to free space. */
  keptByBrowser: boolean;
}

/**
 * How much of the browser's storage this site is using, and whether the
 * browser has promised to keep it. Shown in the About box.
 *
 * Both figures come from the browser and are approximate; Chrome deliberately
 * blurs them. They are read once, when this appears.
 */
export default function StorageUsage() {
  const [figures, setFigures] = useState<StorageFigures | null>(null);

  useEffect(() => {
    // Ignores an answer that arrives after this has gone from the screen.
    let stillWanted = true;
    void (async () => {
      if (!navigator.storage?.estimate) return;
      const estimate = await navigator.storage.estimate();
      const keptByBrowser = (await navigator.storage.persisted?.()) ?? false;
      if (stillWanted) {
        setFigures({ usedBytes: estimate.usage ?? 0, allowedBytes: estimate.quota ?? 0, keptByBrowser });
      }
    })();
    return () => {
      stillWanted = false;
    };
  }, []);

  if (!figures || figures.allowedBytes === 0) return null;
  const nearlyFull = figures.usedBytes / figures.allowedBytes > STORAGE_WARNING_FRACTION;

  return (
    <div className={styles.storageUsage}>
      <div>
        Using {formatBytes(figures.usedBytes)} of the {formatBytes(figures.allowedBytes)} this browser allows.
      </div>
      <div>
        {figures.keptByBrowser
          ? "The browser has agreed to keep your builds."
          : BUILDS_NOT_KEPT_MESSAGE}
      </div>
      {nearlyFull && (
        <div className={styles.storageWarning}>
          Storage is nearly full: export builds you want to keep, and delete ones you no longer need.
        </div>
      )}
    </div>
  );
}

/** A number of bytes as a person would say it: "14 MB", "120 GB". */
function formatBytes(byteCount: number): string {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let value = byteCount;
  let unitIndex = 0;
  // Divide down by 1024 until the number is under 1024, or the units run out.
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  const rounded = value >= 10 || unitIndex === 0 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded} ${units[unitIndex]}`;
}
