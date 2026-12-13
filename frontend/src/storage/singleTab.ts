/**
 * Keeps Domino Designer to one browser tab at a time. Two tabs would each save
 * their own copy of the same build and inventory over the other's.
 *
 * Uses a Web Lock: a named lock the browser shares between every tab of the
 * same site, held by at most one tab at a time and let go automatically when
 * that tab closes.
 */

const SINGLE_TAB_LOCK_NAME = "domino-designer-open";

/**
 * Takes the lock for this tab, for as long as the tab is open. Resolves to
 * false if another tab already holds it. A browser without Web Locks is let
 * through, unguarded.
 */
export function holdSingleTabLock(): Promise<boolean> {
  if (!("locks" in navigator)) return Promise.resolve(true);
  return new Promise((resolve) => {
    void navigator.locks.request(SINGLE_TAB_LOCK_NAME, { ifAvailable: true }, (lock) => {
      // `ifAvailable` hands over null, rather than waiting, when another tab has it.
      if (!lock) {
        resolve(false);
        return;
      }
      resolve(true);
      // The lock is held until the promise returned here settles; this one
      // never does, so the lock goes only when the tab closes.
      return new Promise<void>(() => {});
    });
  });
}
