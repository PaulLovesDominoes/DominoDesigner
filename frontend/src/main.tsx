import React from "react";
import ReactDOM from "react-dom/client";

import App from "./App";
import { initDominoData } from "./build-designer/dominoes/store";
import { initDominoSelectionPruning } from "./build-designer/dominoes/selectionStore";
import { initDominoColorMemoryPruning } from "./build-designer/dominoes/colorMemory";
import { initColorLookup } from "./domino-inventory/colorLookupStore";
import { initImageMapPruning } from "./build-designer/domino-coloring/image-map/assetStore";
import { initFileDropGuard } from "./utils/fileDrop";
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

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
