import type { ComponentType } from "react";

import type { Position } from "../../../types";
import type { PlanModel } from "../model";
import type { PageOrientation, PaperSizeId } from "../paper";
import type { LaidOutLayout } from "./sheet";

/**
 * What an element's Layout is: how it is cut into pages and what each page
 * draws, settled by the element itself.
 *
 * An element type declares its layout (`layoutPlan` on DDObjectTypeDefinition),
 * usually in its own folder, built from the helpers in `toolkit/`. The Layout
 * plan reaches it through `PlanModel.layout`, asks it for finished sheets, and
 * draws them (emitHtml.ts) without knowing which element they came from. So a
 * new kind of element with dominoes laid out unlike any other brings a layout
 * of its own and changes nothing else.
 *
 * Only types live here, so any module may import it.
 */

/** The units an element's markings (`LayoutMarkings`) are printed in. */
export type MarkingUnits = "English" | "Metric";

/** The Layout settings every element's layout shares. */
export interface CommonLayoutOptions {
  orientation: PageOrientation;
  paper: PaperSizeId;
  /**
   * The units the legend page lists the element's distances for marking out
   * in (a circle field's circles). Those are always listed for an element that
   * gives them, and the choice is only offered for one.
   */
  markingUnits: MarkingUnits;
  /**
   * Whether row and column numbers are printed beside each page's drawing,
   * wherever the element's layout puts them. On by default; turning it off
   * gives the room back.
   */
  numberRowsAndColumns: boolean;
}

/** What a layout's part of the options dialog is given. */
export interface LayoutSettingsProps<TSettings> {
  model: PlanModel;
  common: CommonLayoutOptions;
  settings: TSettings;
  update: (patch: Partial<TSettings>) => void;
}

/**
 * One kind of Layout, with settings of its own (`TSettings`).
 *
 * `id`, `defaultSettings` and `Settings` must be the same every time the
 * element is asked: the settings are remembered under the id, and a new
 * `Settings` component on every call would make React rebuild the options
 * panel on every keystroke. Only `layOut` may close over the element's own
 * data (a circle field's axes).
 */
export interface ElementLayout<TSettings> {
  /** The settings are remembered under this, apart from every other layout's. */
  id: string;
  defaultSettings: TSettings;
  /** Its settings in the options dialog, and the summary of what they produce. */
  Settings: ComponentType<LayoutSettingsProps<TSettings>>;
  /** The finished sheets, in the order they print. */
  layOut(model: PlanModel, common: CommonLayoutOptions, settings: TSettings): LaidOutLayout;
}

/**
 * An ElementLayout of any settings. `Settings` and `layOut` both take TSettings
 * as an argument, so layouts with different settings can't share one type
 * without this; the same arrangement as AnyBuildPlanDefinition.
 */
export type AnyElementLayout = ElementLayout<any>;

/**
 * Turning an element's own coordinates into a plan's, for a layout that reads
 * the element itself: the same two flips model.ts gives the dominoes.
 */
export interface PlanCoordinates {
  /** A point in the domino positions' mm (y up) to plan mm (y down, from the drawing's top left). */
  toPlanPoint(point: Position): { x: number; y: number };
  /** One of the element's rows (in `dominoRowCol`'s numbering) to its plan row. */
  toPlanRow(elementRow: number): number;
}
