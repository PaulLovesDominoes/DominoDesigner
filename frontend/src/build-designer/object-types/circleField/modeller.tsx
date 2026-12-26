import { useEffect } from "react";

import { generateDominoes, type DominoData } from "../../dominoes/object-model";
import { DominoModeller } from "../../dominoes/modeller";
import { useDominoDataStore } from "../../dominoes/store";
import { restoreDominoColors } from "../../dominoes/colorMemory";
import type { DDObjectModellerProps } from "../base";
import { layoutCircleField } from "./layout";
import { circleLayoutSettings, type CircleFieldDDObject } from "./object-model";

/**
 * The circle field's half of the domino system, following the field's
 * modeller: lay the dominoes out, carry their colors over, put them in the
 * dominoes store, and leave the drawing to the shared DominoModeller. The one
 * thing a field never needed is the direction column, since every circle
 * field domino faces out from the center.
 *
 * Exported for the build-plan tests, which lay a circle field out exactly as
 * it is drawn.
 */
export function placeCircleFieldDominoes(circleField: CircleFieldDDObject): DominoData {
  const layout = layoutCircleField(circleLayoutSettings(circleField));
  const data = generateDominoes(layout.dominoCount);

  // The layout is centered on (0, 0), while positions in the store are measured
  // from the lower-left corner of the element's bounds(), the square of
  // outerRadius round the center. So every domino moves up and right by the
  // radius.
  const offset = circleField.outerRadius;

  // Circle by circle, innermost first, each counter-clockwise from its bottom
  // domino: the order object-model.ts's naming (cell ids, rows and columns)
  // reads the flat indices in.
  let i = 0;
  for (const circle of layout.circles) {
    for (const domino of circle.dominoes) {
      // z stays 0, as for a field.
      data.positions[3 * i] = domino.x + offset;
      data.positions[3 * i + 1] = domino.y + offset;
      data.directions[2 * i] = domino.directionX;
      data.directions[2 * i + 1] = domino.directionY;
      i++;
    }
  }
  return data;
}

/**
 * Reached only through circleFieldDefinition.modeller. Regenerates the
 * dominoes whenever the element changes, then hands drawing to DominoModeller.
 */
export default function CircleFieldModeller({ ddObject }: DDObjectModellerProps<CircleFieldDDObject>) {
  const put = useDominoDataStore((s) => s.put);

  // `ddObject` is the dependency that matters: the store hands back a new
  // object whenever any property changes, and every property can move the
  // dominoes. A plain move recomputes the same positions, which is harmless.
  useEffect(() => {
    const data = placeCircleFieldDominoes(ddObject);
    // Colors for any domino painted before, by circle and place (see
    // dominoes/colorMemory.ts). A no-op the first time.
    restoreDominoColors(ddObject, data);
    put(ddObject.id, data);
  }, [put, ddObject]);

  // DominoModeller puts the dominoes at the lower-left corner of bounds(), the
  // default domino surface, which is the corner the positions are measured from.
  return <DominoModeller ddObjectId={ddObject.id} />;
}
