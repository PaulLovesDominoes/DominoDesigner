import React from "react";
import ReactDOM from "react-dom/client";

import App from "./App";
import { useStore } from "./store";
import { initDominoData } from "./build-designer/dominoes/store";
import { initDominoSelectionPruning } from "./build-designer/dominoes/selectionStore";
import { initDominoColorMemoryPruning } from "./build-designer/dominoes/colorMemory";
import { initColorLookup } from "./domino-inventory/colorLookupStore";
import { initImageMapPruning } from "./build-designer/domino-coloring/image-map/assetStore";
import { initFileDropGuard } from "./utils/fileDrop";
import { openDatabase, requestPersistentStorage } from "./storage/database";
import { holdSingleTabLock } from "./storage/singleTab";
import AnotherTabOpen from "./storage/AnotherTabOpen";
import NewerDatabaseVersion from "./storage/NewerDatabaseVersion";
import { loadSavedInventory, initInventoryAutosave } from "./domino-inventory/inventoryStorage";
import { loadSavedSettings, initSettingsAutosave } from "./settings/settingsStorage";
import { initBuildAutosave } from "./build-designer/build-model/storage/autosave";
import "./global.css";

// Must run before the first render: it is what frees an element's dominoes (and
// its domino selection, its cross-regenerate color memory, and any image mapped
// over it) when the element is deleted, and what keeps the domino-color lookup
// table in sync with the inventory. See initDominoData for why these aren't
// module-load side effects.
initDominoData();
initDominoSelectionPruning();
initDominoColorMemoryPruning();
initColorLookup();
initImageMapPruning();
// Keeps a file dropped in the wrong place from opening in the tab, over the app.
initFileDropGuard();

const root = ReactDOM.createRoot(document.getElementById("root")!);

/**
 * Brings back what was saved, then draws the app. Nothing is drawn until the
 * saved inventory is in the store: drawn sooner, the default colors would show
 * in its place, and an edit made then would be saved over the user's own.
 */
async function startApp() {
  // A second tab would save over the first's work, so it shows a message instead.
  if (!(await holdSingleTabLock())) {
    root.render(<AnotherTabOpen />);
    return;
  }

  const databaseOpenResult = await openDatabase();
  // A database from a later release can't be read safely, so nothing else runs.
  if (databaseOpenResult === "newerVersion") {
    root.render(<NewerDatabaseVersion />);
    return;
  }
  if (databaseOpenResult === "opened") {
    useStore.getState().setStorageAvailable(true);
    await loadSavedInventory();
    await loadSavedSettings();
    // From here on, every change is saved. The app starts on the Home page,
    // and a build is opened — or a new one made — from there.
    initInventoryAutosave();
    initSettingsAutosave();
    initBuildAutosave();
    void requestPersistentStorage();
  }

  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

void startApp();
