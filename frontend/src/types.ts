export type ScreenId = "home" | "dominoInventory" | "buildDesigner" | "structureDesigner";

/** A point on the build plane, in mm, measured from the plane's lower-left origin. */
export interface Position {
  x: number;
  y: number;
}

/**
 * An axis-aligned rectangle on the build plane, in mm, measured from the plane's
 * lower-left origin.
 *
 * Deliberately not named for any one thing that has a rectangle. It started as a
 * DDObject's own footprint — what the camera fits or frames — but the same four
 * numbers describe a rubber-band drag, a region drawn to create an element with,
 * and the placement of an image mapped over a field, none of which is a DDObject.
 */
export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

// "newElement" is the single element-placement tool, whatever type is being
// placed: *which* type that is lives beside it in the store (newElementType),
// not in this union. So registering a placeable type adds nothing here — the
// same split shape-select uses, where dominoShapeSelectId picks a gesture
// within "colorDominoes" rather than being a ToolId of its own.
//
// "colorDominoes" has no toolbar entry — it's entered only via double-click on a
// domino-colorable DDObject (see registry.ts's isDominoColorable), never chosen
// from the toolbar.
export type ToolId = "select" | "newElement" | "colorDominoes";

/**
 * Imperative bridge to the three.js camera, registered from inside the R3F
 * <Canvas> by CameraRig and consumed by UI that lives outside the canvas
 * (toolbar buttons and later object lists).
 */
export interface CameraApi {
  /** Multiply the current zoom by `factor` (e.g. 1.05 to zoom in 5%). */
  zoomBy: (factor: number) => void;
  /** Set an absolute zoom level. */
  zoomTo: (zoom: number) => void;
  /**
   * Look straight down at the whole build plane, fitted to the canvas. This is
   * also the way back from a turned view.
   */
  resetZoom: () => void;
  /**
   * Look straight at the plane a given DDObject is colored on (the registry's
   * getColoringPlane), panned and zoomed so it fills the canvas less a small
   * margin: straight down for an element on the build plane, face-on for a heck
   * wall, level at the front for a fall wall. A no-op for a type with no
   * footprint. Called on entering domino coloring mode (store.ts's
   * enterDominoColoring) and by the toolbar's Fit button inside it — not on
   * ordinary selection.
   */
  frameColoringPlane: (id: string) => void;
  /**
   * Remember the view as it is now. Called on entering domino coloring mode,
   * just before the element is framed, so leaving can put a turned view back.
   */
  rememberView: () => void;
  /**
   * Put back the view rememberView kept, but only if the camera now looks in a
   * different direction from then — that is, if framing the element had to turn
   * it. Otherwise the view is left where coloring left it, zoomed in on the
   * element, as it always has been. Called on leaving domino coloring mode.
   */
  restoreViewIfTurned: () => void;
}

/**
 * A distance to move the view by, in mm, without changing the zoom. See
 * store.ts's pendingCameraShift.
 */
export interface CameraShift {
  x: number;
  y: number;
}
