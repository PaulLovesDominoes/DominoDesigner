import { beforeEach, describe, expect, it, vi } from "vitest";

import { useStore } from "../../store";
import { createDDObject, getDominoColorStorage } from "../object-types/registry";
import type { BuildPlaneDDObject } from "../object-types/buildPlane/object-model";
import type { FieldElementDDObject } from "../object-types/fieldElement/object-model";
import {
  restoreDominoColors,
  useDominoColorMemoryStore,
  type DominoColorsByCell,
  type ReadonlyDominoColorsByCell,
} from "../dominoes/colorMemory";
import { generateDominoes, withHiddenColorId, type DominoData } from "../dominoes/object-model";
import { useDominoDataStore } from "../dominoes/store";
import { useDominoSelectionStore } from "../dominoes/selectionStore";
import { commitDominoColors } from "../dominoes/colorWrites";
import { createEmptyBuildModel, type BuildModel } from "./object-model";

// Opening a build from Home goes through loadBuildModel, and autosave stores
// whatever readBuildModel reads, so between them they decide what every stored
// build holds. Every build numbers its elements from DDO-1, which is why one
// build's colors must never reach the next build's element of the same id.

/** A build named `name` holding one field, DDO-2, with `fieldColors` painted on its bottom row. */
function makeBuild(name: string, fieldColors: number[]): BuildModel {
  const empty = createEmptyBuildModel();
  const plane = empty.ddObjects[empty.rootId] as BuildPlaneDDObject;
  const field = createDDObject("fieldElement", "DDO-2") as FieldElementDDObject;
  const colorByCell: DominoColorsByCell = new Map();
  getDominoColorStorage(field)!.writeColorRun(colorByCell, [0, 0], fieldColors, fieldColors.length);
  const inventoryNumbers = useStore.getState().inventoryEntries.map((entry) => entry.inventoryNumber);
  return {
    ...empty,
    ddObjects: { [plane.id]: { ...plane, name, children: [field.id] }, [field.id]: field },
    dominoColors: colorByCell.size > 0 ? { [field.id]: colorByCell } : {},
    activeColorIds: inventoryNumbers.slice(0, 2).sort((first, second) => first - second),
  };
}

/** The colors on a field's bottom row, read through the field's own storage. */
function bottomRowColors(field: FieldElementDDObject, colorByCell: ReadonlyDominoColorsByCell | undefined): number[] {
  let bottomRow: number[] = [];
  getDominoColorStorage(field)!.readColorRuns(colorByCell ?? new Map(), (_dimensionsIndex, colors, count) => {
    if (bottomRow.length === 0) bottomRow = Array.from(colors.subarray(0, count));
  });
  return bottomRow;
}

/** What a field's modeller does once the build is on screen: new dominoes, colors restored from memory. */
function rebuildDominoes(field: FieldElementDDObject): DominoData {
  const data = generateDominoes(field.rows * field.dominoesPerRow);
  restoreDominoColors(field, data);
  useDominoDataStore.getState().put(field.id, data);
  return data;
}

const fieldOf = () => useStore.getState().ddObjects["DDO-2"] as FieldElementDDObject;

beforeEach(() => {
  // A store test shares one store across the file, so each test starts from
  // the store's first state, with the three per-domino stores emptied too.
  useStore.setState(useStore.getInitialState(), true);
  useDominoDataStore.getState().dominoes.clear();
  useDominoColorMemoryStore.getState().entries.clear();
  useDominoSelectionStore.getState().entries.clear();
});

describe("readBuildModel after loadBuildModel", () => {
  it("gives back the build that was loaded, colors included", () => {
    const build = makeBuild("Spiral", [3, 0, withHiddenColorId(4), 5]);
    useStore.getState().loadBuildModel(build);

    const read = useStore.getState().readBuildModel();
    expect(read.description).toEqual(build.description);
    expect(read.rootId).toBe(build.rootId);
    expect(read.ddObjects).toEqual(build.ddObjects);
    expect(read.dominoColors).toEqual(build.dominoColors);
    expect(read.activeColorIds).toEqual(build.activeColorIds);
  });

  it("reads the colors a user paints after the load, and drops those put back to unassigned", () => {
    useStore.getState().loadBuildModel(makeBuild("Spiral", [3]));
    const data = rebuildDominoes(fieldOf());

    // commitDominoColors is the one route every color write takes.
    commitDominoColors("DDO-2", fieldOf(), data, [[0, 0], [1, 6], [2, 7]]);
    const read = useStore.getState().readBuildModel();
    expect(bottomRowColors(fieldOf(), read.dominoColors["DDO-2"]).slice(0, 4)).toEqual([0, 6, 7, 0]);
  });
});

describe("loading a build", () => {
  it("never lets the last build's colors reach the new build's element of the same id", () => {
    useStore.getState().loadBuildModel(makeBuild("First", [3, 3, 3, 3]));
    // The first build's field on screen, painted, as it would be in the designer.
    expect(Array.from(rebuildDominoes(fieldOf()).colorIds.subarray(0, 4))).toEqual([3, 3, 3, 3]);

    useStore.getState().loadBuildModel(makeBuild("Second", [0, 5]));
    const secondData = rebuildDominoes(fieldOf());
    expect(Array.from(secondData.colorIds.subarray(0, 4))).toEqual([0, 5, 0, 0]);

    const read = useStore.getState().readBuildModel();
    expect(bottomRowColors(fieldOf(), read.dominoColors["DDO-2"]).slice(0, 4)).toEqual([0, 5, 0, 0]);
  });

  it("gives an unpainted element nothing of the last build's element of the same id", () => {
    // The case above is guarded by emptying the domino store, since the new
    // build's own colors replace the old ones in memory. With no colors of its
    // own, only emptying color memory stands between the two.
    useStore.getState().loadBuildModel(makeBuild("First", [3, 3, 3, 3]));
    rebuildDominoes(fieldOf());

    useStore.getState().loadBuildModel(makeBuild("Second", []));
    expect(Array.from(rebuildDominoes(fieldOf()).colorIds).every((color) => color === 0)).toBe(true);
    expect(useStore.getState().readBuildModel().dominoColors).toEqual({});
  });

  it("leaves no domino selection behind under the old build's element ids", () => {
    useStore.getState().loadBuildModel(makeBuild("First", []));
    useDominoSelectionStore.getState().replace("DDO-2", {
      selected: new Set([0, 1]),
      baseSelection: new Set([0, 1]),
      selectionFixedCornerIndex: 0,
      selectionMovingCornerIndex: 1,
    });

    useStore.getState().loadBuildModel(makeBuild("Second", []));
    expect(useDominoSelectionStore.getState().get("DDO-2")).toBeUndefined();
  });

  it("resets the view, emptying undo and redo, but keeps what belongs to no one build", () => {
    useStore.getState().loadBuildModel(makeBuild("First", []));
    useStore.getState().renameBuild("Renamed");
    useStore.getState().setYourName("Pat");
    useStore.setState({ selectedDDObjectId: "DDO-2", dominoColoringId: "DDO-2" });
    expect(useStore.getState().undoStack).toHaveLength(1);

    useStore.getState().loadBuildModel(makeBuild("Second", []));
    const state = useStore.getState();
    expect(state.undoStack).toEqual([]);
    expect(state.redoStack).toEqual([]);
    expect(state.selectedDDObjectId).toBeNull();
    expect(state.dominoColoringId).toBeNull();
    // Kept across the load (KEPT_ACROSS_DESIGN_LOAD).
    expect(state.yourName).toBe("Pat");
  });

  it("keeps the camera bridge, and shows the whole of the new build", () => {
    const cameraApi = {
      zoomBy: vi.fn(),
      zoomTo: vi.fn(),
      resetZoom: vi.fn(),
      frameColoringPlane: vi.fn(),
      rememberView: vi.fn(),
      restoreViewIfTurned: vi.fn(),
    };
    useStore.getState().setCameraApi(cameraApi);

    useStore.getState().loadBuildModel(makeBuild("First", []));
    expect(useStore.getState().cameraApi).toBe(cameraApi);
    expect(cameraApi.resetZoom).toHaveBeenCalledTimes(1);
  });
});
