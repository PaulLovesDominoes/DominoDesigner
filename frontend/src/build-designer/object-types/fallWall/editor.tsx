import { useMemo } from "react";

import {
  NumberField,
  ReadOnlyField,
  SectionHeader,
  SelectField,
} from "../../../components/PropertyFields";
import { UnitNumberField } from "../../../components/UnitNumberField";
import { useStore } from "../../../store";
import { FORM_FACTOR_IDS, getFormFactorLabel } from "../../../form-factors/registry";
import { inventoryFormFactors } from "../../../domino-inventory/object-model";
import { FINE_UNIT_STEP } from "../../../utils/units";
import type { DDObjectEditorProps } from "../base";
import { MIN_STAIRS } from "./layout";
import {
  displayLength,
  fallWallLayout,
  fallWallWithFormFactor,
  lengthFromDisplay,
  type FallWallDDObject,
} from "./object-model";

/** What the (?) beside Domino Size explains; the same wording as a field's. */
const FORM_FACTOR_EXPLANATION =
  "Only domino sizes which are in your inventory are available to be selected. To build with another " +
  "domino size, add some dominoes in that size to your inventory (its Size column).\n\n" +
  "Once created, the domino size is fixed for the fall wall " +
  "(at least for now).";

/** One wall's measurements, each a length stored in mm. */
type WallLength = "wallWidth" | "rise" | "tread" | "landingDepth";

const WALL_LENGTH_LABELS: Record<WallLength, string> = {
  wallWidth: "Width",
  rise: "Rise",
  tread: "Tread depth",
  landingDepth: "Landing depth",
};

/**
 * Decimal places Dominoes per wall is shown to, so a third doesn't show a long
 * tail of digits. Kept generous because the box puts back the shown value
 * whenever it differs from what is being typed, so this is also as many places
 * as can be typed.
 */
const DOMINOES_PER_WALL_DECIMALS = 4;
const roundDominoesPerWall = (value: number) => {
  const scale = 10 ** DOMINOES_PER_WALL_DECIMALS;
  return Math.round(value * scale) / scale;
};

/**
 * Property controls for a fall wall. Reached only through
 * fallWallDefinition.editor. Every control previews live on the canvas.
 *
 * Like the heck wall's editor, this reads the app store for what its
 * `ddObject` can't tell it: whether the dialog is creating the element (the
 * only time its domino size can be chosen), and which domino sizes the
 * inventory has colors in.
 */
export default function FallWallEditor({ ddObject, update }: DDObjectEditorProps<FallWallDDObject>) {
  const creating = useStore((s) => s.creatingDDObjectId === ddObject.id);
  const inventoryEntries = useStore((s) => s.inventoryEntries);
  const setNewElementFormFactor = useStore((s) => s.setNewElementFormFactor);

  // Memoized: a selector returning this fresh Set would re-render forever.
  const formFactorsWithColors = useMemo(
    () => new Set(inventoryFormFactors(inventoryEntries)),
    [inventoryEntries],
  );

  // The counts are read from the layout itself rather than from the domino
  // store, whose count only catches up once the modeller has regenerated. They
  // are what is actually laid out, after every limit (layout.ts).
  const layout = fallWallLayout(ddObject);

  /**
   * One of the wall's lengths, in the shared display unit. Every one steps by
   * FINE_UNIT_STEP, the width included: walls are made in widths a whole inch
   * or so apart, where the usual UNIT_STEP jumps too far.
   */
  const wallLengthField = (key: WallLength) => (
    <UnitNumberField
      key={key}
      label={WALL_LENGTH_LABELS[key]}
      value={displayLength(ddObject, ddObject[key])}
      min={0}
      steps={FINE_UNIT_STEP}
      unit={ddObject.displayUnit}
      onUnitChange={(displayUnit) => update({ displayUnit })}
      onChange={(value) => update({ [key]: lengthFromDisplay(ddObject, value) })}
    />
  );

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
            update(fallWallWithFormFactor(ddObject, formFactor));
          }}
        />
      ) : (
        <ReadOnlyField label="Domino Size" value={getFormFactorLabel(ddObject.formFactor)} />
      )}

      <SectionHeader>Walls</SectionHeader>
      <NumberField
        label="Walls wide"
        value={layout.wallsWide}
        min={1}
        step={1}
        onChange={(wallsWide) => update({ wallsWide })}
      />
      <NumberField
        label="Walls high"
        value={layout.wallsHigh}
        min={1}
        step={1}
        onChange={(wallsHigh) => update({ wallsHigh })}
      />

      <SectionHeader>Each wall</SectionHeader>
      {wallLengthField("wallWidth")}
      {/* The landing counts as one of the stairs. */}
      <NumberField
        label="Stairs"
        value={layout.stairs}
        min={MIN_STAIRS}
        step={1}
        narrow
        onChange={(stairs) => update({ stairs })}
      />
      {wallLengthField("rise")}
      {wallLengthField("tread")}
      {wallLengthField("landingDepth")}

      <SectionHeader>Dominoes</SectionHeader>
      {/* Fractional, as builders count it: three walls of 25⅓ hold 76. */}
      <NumberField
        label="Dominoes per wall"
        value={roundDominoesPerWall(layout.dominoesPerWall)}
        min={1}
        float
        narrow
        onChange={(dominoesPerWall) => update({ dominoesPerWall })}
      />
      <ReadOnlyField label="Rows" value={layout.rowCount.toLocaleString()} />
      <ReadOnlyField label="Dominoes per row" value={layout.dominoesPerRow.toLocaleString()} />
      <ReadOnlyField label="Total dominoes" value={layout.dominoCount.toLocaleString()} />
    </>
  );
}
