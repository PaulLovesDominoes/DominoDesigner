import { useMemo } from "react";

import { NumberField, ReadOnlyField, SelectField } from "../../../components/PropertyFields";
import { useStore } from "../../../store";
import { FORM_FACTOR_IDS, getFormFactorLabel } from "../../../form-factors/registry";
import { inventoryFormFactors } from "../../../domino-inventory/object-model";
import type { DDObjectEditorProps } from "../base";
import { CIRCLE_GROWTH_CHOICES, CIRCLE_TRIGGER_METHODS, layoutCircleField, type CircleTriggerMethod } from "./layout";
import type { BuildPlaneDDObject } from "../buildPlane/object-model";
import {
  circleLayoutSettings,
  drawnCircleRadius,
  normalizeCircleField,
  refitCircleFieldFormFactor,
  type CircleFieldDDObject,
  type CircleGrowth,
} from "./object-model";

/** What the (?) beside Domino Size explains; the same wording as a field's. */
const FORM_FACTOR_EXPLANATION =
  "Only domino sizes which are in your inventory are available to be selected. To build with another " +
  "domino size, add some dominoes in that size to your inventory (its Size column).\n\n" +
  "Once created, the domino size is fixed for the circle field " +
  "(at least for now).";

/** What the (?) beside Trigger explains. */
const TRIGGER_EXPLANATION =
  "How the topple is started in the middle of the field.\n\n" +
  "Domino trigger: seven dominoes inside the circle of 8 pass the topple from the trigger line to " +
  "the circle of 8.\n\n" +
  "Lever: an empty middle for a lever, which the trigger line knocks to start the circle of 8.\n\n" +
  "Dropped ball or cone: an empty middle where something is dropped onto the circle of 8. No " +
  "trigger line comes in, so no wider spaces are kept for one.";

const TRIGGER_LABELS: Record<CircleTriggerMethod, string> = {
  dominoTrigger: "Domino trigger",
  lever: "Lever",
  centerDevice: "Dropped ball or cone",
};

/** What the (?) beside Dominoes Added Per Circle explains. */
const GROWTH_EXPLANATION =
  "How many more dominoes each circle has than the one inside it.\n\n" +
  "With 4, every circle has a domino on all four lines out from the middle.\n\n" +
  "With 6, every other circle has the middle of a space on the left and right lines instead.";

// SelectField offers text values, so the growth choices go in as text.
const GROWTH_OPTIONS = CIRCLE_GROWTH_CHOICES.map(String);

/**
 * Property controls for a circle field. Reached only through
 * circleFieldDefinition.editor. Every control previews live on the canvas.
 *
 * Like the field's editor, this reads the app store for what its `ddObject`
 * can't tell it: whether the dialog is creating the element (the only time its
 * domino size can be chosen), the circle that was drawn, and which domino
 * sizes the inventory has colors in.
 */
export default function CircleFieldEditor({ ddObject, update }: DDObjectEditorProps<CircleFieldDDObject>) {
  const creating = useStore((s) => s.creatingDDObjectId === ddObject.id);
  const creationDrag = useStore((s) => s.creationDrag);
  // The build plane's size, which the drawn circle was kept inside. Read as two
  // numbers rather than through getDDObjectBounds, which makes a new object on
  // every call and so can't be a selector on its own.
  const planeWidth = useStore((s) => (s.ddObjects[s.rootId] as BuildPlaneDDObject).width);
  const planeHeight = useStore((s) => (s.ddObjects[s.rootId] as BuildPlaneDDObject).height);
  const inventoryEntries = useStore((s) => s.inventoryEntries);
  const setNewElementFormFactor = useStore((s) => s.setNewElementFormFactor);

  // Memoized: a selector returning this fresh Set would re-render forever.
  const formFactorsWithColors = useMemo(
    () => new Set(inventoryFormFactors(inventoryEntries)),
    [inventoryEntries],
  );

  // The total is counted from the layout itself rather than from the domino
  // store, whose count only catches up once the modeller has regenerated.
  const dominoCount = useMemo(
    () => layoutCircleField(circleLayoutSettings(ddObject)).dominoCount,
    [ddObject],
  );

  // Every edit puts the radius back on the outermost dominoes.
  const set = (patch: Partial<CircleFieldDDObject>) => update(normalizeCircleField({ ...ddObject, ...patch }));

  return (
    <>
      {/* Chosen only while creating, as for a field. */}
      {creating ? (
        <SelectField
          label="Domino Size"
          value={ddObject.formFactor}
          options={FORM_FACTOR_IDS}
          labelOf={getFormFactorLabel}
          isOptionDisabled={(id) => id !== ddObject.formFactor && !formFactorsWithColors.has(id)}
          explanation={FORM_FACTOR_EXPLANATION}
          onChange={(formFactor) => {
            setNewElementFormFactor(formFactor);
            update(
              creationDrag
                ? refitCircleFieldFormFactor(
                    ddObject,
                    formFactor,
                    drawnCircleRadius(creationDrag, { x: 0, y: 0, width: planeWidth, height: planeHeight }),
                  )
                : normalizeCircleField({ ...ddObject, formFactor }),
            );
          }}
        />
      ) : (
        <ReadOnlyField label="Domino Size" value={getFormFactorLabel(ddObject.formFactor)} />
      )}

      <SelectField
        label="Trigger"
        value={ddObject.triggerMethod}
        options={CIRCLE_TRIGGER_METHODS}
        labelOf={(method) => TRIGGER_LABELS[method]}
        explanation={TRIGGER_EXPLANATION}
        onChange={(triggerMethod) => set({ triggerMethod })}
      />

      <NumberField
        label="Circles"
        value={ddObject.circleCount}
        min={1}
        step={1}
        onChange={(circleCount) => set({ circleCount })}
      />
      <SelectField
        label="Dominoes added per circle"
        value={String(ddObject.dominoesAddedPerCircle)}
        options={GROWTH_OPTIONS}
        explanation={GROWTH_EXPLANATION}
        onChange={(growth) => set({ dominoesAddedPerCircle: Number(growth) as CircleGrowth })}
      />
      <ReadOnlyField label="Total dominoes" value={dominoCount.toLocaleString()} />
      <ReadOnlyField label="Outer diameter" value={(2 * ddObject.outerRadius).toFixed(1)} unit="mm" />

      {/* All three are clear space, not center-to-center distances. */}
      <NumberField
        label="Domino spacing"
        value={ddObject.dominoSpacing}
        unit="mm"
        float
        onChange={(dominoSpacing) => set({ dominoSpacing })}
      />
      {/* A dropped ball or cone brings no trigger line in, so there is no
          trigger-line spacing to set. */}
      {ddObject.triggerMethod !== "centerDevice" && (
        <NumberField
          label="Trigger line spacing"
          value={ddObject.triggerSpacing}
          unit="mm"
          float
          onChange={(triggerSpacing) => set({ triggerSpacing })}
        />
      )}
      <NumberField
        label="Minimum circle gap"
        value={ddObject.minCircleGap}
        unit="mm"
        float
        onChange={(minCircleGap) => set({ minCircleGap })}
      />
    </>
  );
}
