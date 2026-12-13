import { useCallback, useEffect, useState } from "react";

import { listStoredBuilds } from "../build-designer/build-model/storage/buildStorage";
import type { BuildRecord } from "../build-designer/build-model/storage/buildRecords";

/**
 * The stored builds, most recently changed first, read from browser storage
 * when the Home page appears and again whenever `refreshBuildList` is called —
 * after anything that adds, renames or removes one.
 *
 * `builds` is null until the first read finishes, so the page can tell "still
 * reading" from "there are none".
 */
export function useStoredBuildList() {
  const [builds, setBuilds] = useState<BuildRecord[] | null>(null);

  const refreshBuildList = useCallback(async () => {
    setBuilds(await listStoredBuilds());
  }, []);

  // Read once when the page appears. The Home page is mounted afresh each time
  // it is shown (App.tsx shows one screen at a time), so returning to it from
  // the Build Designer reads the list again, with that build's latest change.
  useEffect(() => {
    void refreshBuildList();
  }, [refreshBuildList]);

  return { builds, refreshBuildList };
}
