import { RiLayoutGridLine } from "@remixicon/react";

import type { BuildPlanDefinition } from "../base";
import { openPlanTab } from "../html";
import type { AnyElementLayout, CommonLayoutOptions, MarkingUnits } from "./elementLayout";
import { emitLayoutHtml } from "./emitHtml";
import LayoutPlanEditor from "./options";

/**
 * The Layout plan: a picture of the element, one cell per domino, in the
 * assigned colours with a legend number inside each. This is the document a
 * builder works from on site.
 *
 * How the element is cut into pages and drawn is its own layout's to say
 * (PlanModel.layout, elementLayout.ts). This plan holds the settings every
 * layout shares, remembers each layout's own, and draws what the layout
 * produces.
 */

/** The ids are the labels the user sees, as for PAGINATION_MODES. */
export const MARKING_UNITS: readonly MarkingUnits[] = ["English", "Metric"];

export interface LayoutPlanOptions extends CommonLayoutOptions {
  /**
   * Each layout's own settings, under its id, as last set. A layout not yet
   * set has none here and starts from its defaults.
   */
  layoutSettings: Record<string, unknown>;
}

const LAYOUT_DEFAULT_OPTIONS: LayoutPlanOptions = {
  orientation: "Landscape",
  paper: "Letter",
  markingUnits: "English",
  numberRowsAndColumns: true,
  layoutSettings: {},
};

/**
 * A layout's settings as last set, over its defaults, so a setting added to a
 * layout since they were remembered starts at its default.
 */
export function layoutSettingsFor(layout: AnyElementLayout, options: LayoutPlanOptions): unknown {
  return { ...layout.defaultSettings, ...(options.layoutSettings[layout.id] as object | undefined) };
}

export const layoutPlanDefinition: BuildPlanDefinition<LayoutPlanOptions> = {
  id: "layout",
  menuLabel: "Print Layout",
  icon: RiLayoutGridLine,
  title: "Print Layout",
  defaultOptions: LAYOUT_DEFAULT_OPTIONS,
  Options: LayoutPlanEditor,
  documentTitle: (model) => `Layout — ${model.ddObjectName}`,
  render: (model, options) =>
    emitLayoutHtml(model, model.layout.layOut(model, options, layoutSettingsFor(model.layout, options)), options),
  actionLabel: "Output for Print",
  deliver: (document) => openPlanTab(document),
};
