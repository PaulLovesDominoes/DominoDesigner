import { RiSquareFill } from "@remixicon/react";

import type { DDObjectBase, DDObjectId, DDObjectTypeDefinition } from "../base";
import type { Bounds } from "../../../types";
import { fromMm, roundDisplay, toMm, UNIT_OPTIONS, type LengthUnit } from "../../../utils/units";
import {
  hexForJson,
  readHexColor,
  readIdList,
  readNumber,
  readOneOf,
} from "../../build-model/file/readPropertyFields";
import BuildPlaneEditor from "./editor";
import BuildPlaneModeller from "./modeller";

/**
 * Level-0 root of the hierarchy: the surface a build sits on. It is the sole
 * source of truth for the plane's size and color — both the rendered plane and
 * the camera's fit read from here. Children are the FieldElements placed on it.
 */
export interface BuildPlaneDDObject extends DDObjectBase {
  type: "buildPlane";
  /** millimetres — kept in sync with displayWidth/displayUnit, see withDisplay*() below */
  width: number;
  /** millimetres — kept in sync with displayHeight/displayUnit, see withDisplay*() below */
  height: number;
  /** The value the user actually typed for width, in displayUnit. */
  displayWidth: number;
  /** The value the user actually typed for height, in displayUnit. */
  displayHeight: number;
  /** Unit displayWidth/displayHeight are expressed in; shared by both fields. */
  displayUnit: LengthUnit;
  /** 8-bit RGB as a "#rrggbb" hex string */
  color: string;
  /** DDObject ids of child elements */
  children: DDObjectId[];
}

/**
 * The single place the display-value/unit <-> millimetre relationship for a
 * BuildPlaneDDObject is expressed, mirroring fieldElement/object-model.ts's
 * normalizeSize. width/height (mm) are canonical for bounds()/the modeller;
 * displayWidth/displayHeight/displayUnit hold exactly what the user typed, so
 * the editor never shows float noise from repeatedly round-tripping a value
 * through mm and back.
 */
export const withDisplayWidth = (
  ddObject: BuildPlaneDDObject,
  displayWidth: number,
): Partial<BuildPlaneDDObject> => ({
  displayWidth,
  width: toMm(displayWidth, ddObject.displayUnit),
});

export const withDisplayHeight = (
  ddObject: BuildPlaneDDObject,
  displayHeight: number,
): Partial<BuildPlaneDDObject> => ({
  displayHeight,
  height: toMm(displayHeight, ddObject.displayUnit),
});

/**
 * Switching units doesn't change the plane's physical size — only how it's
 * displayed — so this recomputes displayWidth/displayHeight from the
 * unaffected canonical width/height, rather than converting the (possibly
 * already-rounded) display values themselves.
 */
export const withDisplayUnit = (
  ddObject: BuildPlaneDDObject,
  displayUnit: LengthUnit,
): Partial<BuildPlaneDDObject> => ({
  displayUnit,
  displayWidth: roundDisplay(fromMm(ddObject.width, displayUnit), displayUnit),
  displayHeight: roundDisplay(fromMm(ddObject.height, displayUnit), displayUnit),
});

/**
 * Grows the plane, never shrinking it, until it holds `bounds` — the region
 * that elements just added to the build occupy, in the plane's own mm. The
 * plane's corner is fixed at 0,0, so only its far edges move. Returns the plane
 * unchanged (the same object) when it already holds them.
 *
 * The typed display values are worked out again from the new size in mm, the
 * same way withDisplayUnit does, since a grown size is not one the user typed.
 */
export function grownToHold(plane: BuildPlaneDDObject, bounds: Bounds): BuildPlaneDDObject {
  const width = Math.max(plane.width, bounds.x + bounds.width);
  const height = Math.max(plane.height, bounds.y + bounds.height);
  if (width === plane.width && height === plane.height) return plane;
  const grown = { ...plane, width, height };
  return { ...grown, ...withDisplayUnit(grown, plane.displayUnit) };
}

/**
 * The name a new build starts with, until the user gives it one. A build's name
 * is its build plane's name: the plane is the root of the build's elements, so
 * it stands for the build as a whole.
 */
export const DEFAULT_BUILD_NAME = "Untitled Build";

export const buildPlaneDefinition: DDObjectTypeDefinition<BuildPlaneDDObject> = {
  type: "buildPlane",
  icon: RiSquareFill,
  defaultName: DEFAULT_BUILD_NAME,
  create: (id) => ({
    id,
    type: "buildPlane",
    name: DEFAULT_BUILD_NAME,
    width: 1500,
    height: 1500,
    displayWidth: 1.5,
    displayHeight: 1.5,
    displayUnit: "m",
    color: "#c8b28a",
    children: [],
  }),
  editor: BuildPlaneEditor,
  elementStorage: {
    typeVersion: "1.0",
    writePropertyFields: (plane) => ({
      width: plane.width,
      height: plane.height,
      displayWidth: plane.displayWidth,
      displayHeight: plane.displayHeight,
      displayUnit: plane.displayUnit,
      color: hexForJson(plane.color),
      children: [...plane.children],
    }),
    readPropertyFields: (propertyFields, { id, name }) => ({
      id,
      type: "buildPlane",
      name,
      width: readNumber(propertyFields, "width", id),
      height: readNumber(propertyFields, "height", id),
      displayWidth: readNumber(propertyFields, "displayWidth", id),
      displayHeight: readNumber(propertyFields, "displayHeight", id),
      displayUnit: readOneOf(propertyFields, "displayUnit", UNIT_OPTIONS, id),
      color: readHexColor(propertyFields, "color", id),
      // Only the ids' form is checked here; the shared reader checks that each
      // one names an element in the file.
      children: readIdList(propertyFields, "children", id),
    }),
  },
  modeller: BuildPlaneModeller,
  // Origin is the plane's lower-left corner, so it sits at 0,0 by definition.
  bounds: ({ width, height }) => ({ x: 0, y: 0, width, height }),
  // The plane is the world frame, not a movable object — never selectable.
  selectable: false,
  // The plane's name is the build's name, edited at the top of the sidebar
  // (BuildNameField) and nowhere else.
  nameEditedInPropertiesDialog: false,
};