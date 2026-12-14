/**
 * Changing which build is on screen, with browser storage kept in step: the
 * build being left is saved first, and the one arriving is either already
 * stored or stored by autosave as soon as it is on screen.
 *
 * Everything that puts a different build on screen goes through here rather
 * than calling loadBuildModel directly. A load without the save before it
 * would lose the last changes to the build being left: autosave works by
 * comparing the build on screen with what it last wrote, and after a load the
 * build on screen is a different one.
 */

import { useStore } from "../../../store";
import { createEmptyBuildModel } from "../object-model";
import { loadStoredBuild } from "./buildStorage";
import { flushBuildAutosave, markOpenBuildAsSaved, scheduleBuildSave } from "./autosave";

/**
 * Opens a stored build in the Build Designer. Resolves to false, changing
 * nothing, if there is no build stored under this id.
 */
export async function openStoredBuild(designId: string): Promise<boolean> {
  const buildModel = await loadStoredBuild(designId);
  if (!buildModel) return false;
  await flushBuildAutosave();
  const appState = useStore.getState();
  appState.loadBuildModel(buildModel);
  // It is stored exactly as it now stands, so there is nothing to write back —
  // unless its active colors were stored as "all", which the load has just
  // turned into a list that needs saving.
  markOpenBuildAsSaved(buildModel.activeColorIds !== "all");
  appState.setScreen("buildDesigner");
  return true;
}

/** Starts a new, empty build in the Build Designer, which autosave stores straight away. */
export async function openNewBuild(): Promise<void> {
  await flushBuildAutosave();
  const appState = useStore.getState();
  appState.loadBuildModel(createEmptyBuildModel());
  scheduleBuildSave();
  appState.setScreen("buildDesigner");
}

/** Saves whatever is waiting, then goes back to the Home page. */
export async function leaveBuildDesigner(): Promise<void> {
  await flushBuildAutosave();
  useStore.getState().setScreen("home");
}
