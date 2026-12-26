import { useMemo } from "react";

import {
  CheckboxField,
  NumberField,
  ReadOnlyField,
  SectionHeader,
  SelectField,
} from "../../../components/PropertyFields";
import { UnitNumberField } from "../../../components/UnitNumberField";
import { useStore } from "../../../store";
import { FORM_FACTOR_IDS, getFormFactorLabel, getFormFactorSize } from "../../../form-factors/registry";
import { inventoryFormFactors } from "../../../domino-inventory/object-model";
import { FINE_UNIT_STEP, formatLength } from "../../../utils/units";
import type { DDObjectEditorProps } from "../base";
import { clampedOverlap } from "./layout";
import {
  clampedTiltDegrees,
  displayLength,
  heckWallLayout,
  heckWallWithFormFactor,
  lengthFromDisplay,
  type HeckWallDDObject,
} from "./object-model";

/** What the (?) beside Domino Size explains; the same wording as a field's. */
const FORM_FACTOR_EXPLANATION =
  "Only domino sizes which are in your inventory are available to be selected. To build with another " +
  "domino size, add some dominoes in that size to your inventory (its Size column).\n\n" +
  "Once created, the domino size is fixed for the heck wall " +
  "(at least for now).";

/** The board measurements, each a length along the face stored in mm. */
type BoardLength = "boardWidth" | "boardHeight" | "floorGap" | "triggerBoardHeight";

const BOARD_LENGTH_LABELS: Record<BoardLength, string> = {
  boardWidth: "Board width",
  boardHeight: "Board height",
  floorGap: "Gap to floor",
  triggerBoardHeight: "Trigger board height",
};

const BOARD_LENGTHS: readonly BoardLength[] = ["boardWidth", "boardHeight", "floorGap", "triggerBoardHeight"];

/**
 * The short lengths, a few inches at most, whose steppers move by
 * FINE_UNIT_STEP; the board's width and height keep the usual UNIT_STEP.
 */
const FINE_STEPPED_LENGTHS: ReadonlySet<BoardLength> = new Set(["floorGap", "triggerBoardHeight"]);

/**
 * Property controls for a heck wall. Reached only through
 * heckWallDefinition.editor. Every control previews live on the canvas.
 *
 * Like the circle field's editor, this reads the app store for what its
 * `ddObject` can't tell it: whether the dialog is creating the element (the
 * only time its domino size can be chosen), and which domino sizes the
 * inventory has colors in.
 */
export default function HeckWallEditor({ ddObject, update }: DDObjectEditorProps<HeckWallDDObject>) {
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
  // are what is actually laid out: a count typed past what fits shows capped.
  const layout = heckWallLayout(ddObject);
  const dominoLength = getFormFactorSize(ddObject.formFactor).length;

  const perRow =
    layout.dominoesPerOddRow === layout.dominoesPerEvenRow
      ? layout.dominoesPerOddRow.toLocaleString()
      : `${layout.dominoesPerOddRow.toLocaleString()} in odd rows, ` +
        `${layout.dominoesPerEvenRow.toLocaleString()} in even rows`;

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
            update(heckWallWithFormFactor(ddObject, formFactor));
          }}
        />
      ) : (
        <ReadOnlyField label="Domino Size" value={getFormFactorLabel(ddObject.formFactor)} />
      )}

      <SectionHeader>Board</SectionHeader>
      {/* Every length is measured along the face, as on the real board, and
          all of them share the one display unit. */}
      {BOARD_LENGTHS.map((key) => (
        <UnitNumberField
          key={key}
          label={BOARD_LENGTH_LABELS[key]}
          value={displayLength(ddObject, ddObject[key])}
          min={0}
          steps={FINE_STEPPED_LENGTHS.has(key) ? FINE_UNIT_STEP : undefined}
          unit={ddObject.displayUnit}
          onUnitChange={(displayUnit) => update({ displayUnit })}
          onChange={(value) => update({ [key]: lengthFromDisplay(ddObject, value) })}
        />
      ))}
      <NumberField
        label="Tilt from vertical"
        value={ddObject.tiltDegrees}
        unit="degrees"
        step={1}
        float
        narrow
        onChange={(tiltDegrees) => update({ tiltDegrees: clampedTiltDegrees(tiltDegrees) })}
      />
      {/* Board height + gap to floor − trigger board height: the part of the
          face above the trigger board. */}
      <ReadOnlyField
        label="Buildable height"
        value={formatLength(layout.buildableHeight, ddObject.displayUnit)}
      />

      <SectionHeader>Dominoes</SectionHeader>
      <NumberField
        label="Overlap"
        value={ddObject.overlap}
        unit="mm"
        float
        onChange={(overlap) => update({ overlap: clampedOverlap(overlap, dominoLength) })}
      />
      <CheckboxField
        label="Fill the board"
        value={ddObject.fitToBoard}
        onChange={(fitToBoard) =>
          // Turning it off starts the counts at what is filling the board now,
          // so the wall doesn't change until a count does.
          update(
            fitToBoard
              ? { fitToBoard }
              : {
                  fitToBoard,
                  rowCount: layout.rowCount,
                  regularDominoesPerOddRow: layout.regularDominoesPerOddRow,
                  oddRowEndSupport: layout.oddRowEndSupport,
                },
          )
        }
      />
      {ddObject.fitToBoard ? (
        <ReadOnlyField label="Rows" value={layout.rowCount.toLocaleString()} />
      ) : (
        <>
          <NumberField
            label="Rows"
            value={layout.rowCount}
            min={1}
            step={1}
            onChange={(rowCount) => update({ rowCount })}
          />
          {/* N, the checkerboard's own dominoes in an odd row; the checkbox
              below adds the end domino. */}
          <NumberField
            label="Dominoes per row"
            value={layout.regularDominoesPerOddRow}
            min={1}
            step={1}
            onChange={(regularDominoesPerOddRow) => update({ regularDominoesPerOddRow })}
          />
          <CheckboxField
            label="Plus one for odd row end support"
            value={ddObject.oddRowEndSupport}
            onChange={(oddRowEndSupport) => update({ oddRowEndSupport })}
          />
        </>
      )}
      <ReadOnlyField label="Dominoes in each row" value={perRow} />
      <ReadOnlyField label="Total dominoes" value={layout.dominoCount.toLocaleString()} />
    </>
  );
}
