import type { Bounds } from "../../types";
import type {
  CreationDrag,
  DDObjectBase,
  DDObjectCreationByDrag,
  DDObjectCreationContext,
  DDObjectCreationPreviewProps,
} from "./base";

/**
 * What element types share for `createByDrag` (base.ts): the look of every
 * creation preview, and the common rectangular drag, so a type whose drag
 * draws a rectangle declares it in one line.
 */

/** The colour every creation preview is drawn in. */
export const CREATION_PREVIEW_COLOR = "#4c8dff";

/** How opaque a creation preview is, so the build plane shows through. */
export const CREATION_PREVIEW_OPACITY = 0.25;

/** The rectangle with the drag's two points at opposite corners, whichever way it went. */
export function rectangleOfDrag(drag: CreationDrag): Bounds {
  return {
    x: Math.min(drag.start.x, drag.end.x),
    y: Math.min(drag.start.y, drag.end.y),
    width: Math.abs(drag.start.x - drag.end.x),
    height: Math.abs(drag.start.y - drag.end.y),
  };
}

/** The rectangle being drawn, as a see-through panel. */
function RectangleDragPreview({ drag, z }: DDObjectCreationPreviewProps) {
  const rectangle = rectangleOfDrag(drag);
  // A rectangle with no area yet (the press itself) draws nothing.
  if (rectangle.width <= 0 || rectangle.height <= 0) return null;
  return (
    <mesh position={[rectangle.x + rectangle.width / 2, rectangle.y + rectangle.height / 2, z]}>
      <planeGeometry args={[rectangle.width, rectangle.height]} />
      <meshBasicMaterial
        color={CREATION_PREVIEW_COLOR}
        transparent
        opacity={CREATION_PREVIEW_OPACITY}
        depthWrite={false}
      />
    </mesh>
  );
}

/**
 * The drag for a type drawn as a rectangle, corner to corner: it previews the
 * rectangle and hands it to `createFromRectangle`, which turns it into the
 * type's creation patch. Both points are already on the build plane, so the
 * rectangle is too.
 */
export function rectangleDrag<T extends DDObjectBase>(
  createFromRectangle: (rectangle: Bounds, context: DDObjectCreationContext) => Partial<T> | undefined,
): DDObjectCreationByDrag<T> {
  return {
    Preview: RectangleDragPreview,
    create: (drag, context) => createFromRectangle(rectangleOfDrag(drag), context),
  };
}
