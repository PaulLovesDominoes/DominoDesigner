import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useStore } from "../store";
import {
  getDDObjectEditor,
  getDDObjectIcon,
  isDDObjectSelectable,
  isNameEditedInPropertiesDialog,
  keepTurnedElementInPlace,
} from "../build-designer/object-types/registry";
import type { DDObject } from "../build-designer/object-types/registry";
import type { DDObjectId } from "../build-designer/object-types/base";
import {
  ROTATION_SNAP_DEGREES,
  storedRotation,
} from "../build-designer/object-types/turnOnPlane";
import { describeElementOrigin } from "../build-designer/build-model/elementOrigin";
import { countElementsEditTookOffPlane } from "../build-designer/build-model/elementsOnPlane";
import { NumberField, TextField } from "./PropertyFields";
import styles from "./PropertiesDialog.module.css";

/** How far the Rotation field's up and down arrows turn an element: the rotate handle's Shift snap. */
const ROTATION_STEP_DEGREES = ROTATION_SNAP_DEGREES;

/**
 * The standard property-editing handler for every DDObject type. It owns the
 * dialog chrome, dragging, the shared Name field and the Save/Cancel
 * semantics; the type-specific controls come from the registry, so adding a
 * DDObject type never means editing this file.
 *
 * Edits are written straight to the store as they are typed, which is what
 * makes them visible on the canvas immediately. Cancel and Save are the only
 * two ways to close the dialog: Cancel rolls back to the snapshot taken when
 * the dialog opened, Save keeps the edits. There is deliberately no "X" button
 * or Escape shortcut — both made it too easy to lose in-progress edits.
 */
export default function PropertiesDialog() {
  const editingDDObjectId = useStore((s) => s.editingDDObjectId);

  if (!editingDDObjectId) return null;

  // Keyed so each opening starts with a freshly centered, undragged dialog.
  return <Dialog key={editingDDObjectId} ddObjectId={editingDDObjectId} />;
}

interface Point {
  x: number;
  y: number;
}

function Dialog({ ddObjectId }: { ddObjectId: DDObjectId }) {
  const ddObject = useStore((s) => s.ddObjects[ddObjectId]);
  const rootId = useStore((s) => s.rootId);
  const updateDDObject = useStore((s) => s.updateDDObject);
  const saveProperties = useStore((s) => s.saveProperties);
  const cancelProperties = useStore((s) => s.cancelProperties);
  // How many elements these edits have pushed off the build plane. While it
  // isn't zero, Save is off: the canvas still previews the edit, so the user
  // can see what went past the edge, and Cancel or a smaller value gets back.
  // A number, so it is safe as a selector (a new object would re-render forever).
  const elementsOffPlaneCount = useStore((s) =>
    s.editingSnapshot
      ? countElementsEditTookOffPlane(s.ddObjects, s.rootId, ddObjectId, s.editingSnapshot)
      : 0,
  );

  const dialogRef = useRef<HTMLDivElement>(null);
  // null until measured — see the centring effect below.
  const [position, setPosition] = useState<Point | null>(null);
  // Grab offset within the dialog plus its size, captured at pointer-down.
  const drag = useRef<{ dx: number; dy: number; w: number; h: number } | null>(
    null,
  );

  // center over the canvas area on first paint. Measuring in a layout effect
  // avoids duplicating the CSS sizing rule here, and runs before paint so the
  // dialog is never seen in the wrong place.
  useLayoutEffect(() => {
    const el = dialogRef.current;
    if (!el || position) return;

    const { width, height } = el.getBoundingClientRect();
    const root = getComputedStyle(document.documentElement);
    const px = (name: string) => parseFloat(root.getPropertyValue(name)) || 0;
    const left = px("--sidebar-width");
    // The toolbar now lives in the title bar (its own fixed height is already
    // covered by --titlebar-height); what's below it is ModeHintBar, whose
    // height is intrinsic/content-driven rather than a CSS var, so it's
    // measured directly via the id it renders (ModeHintBar.tsx).
    const modeHintHeight =
      document.getElementById("mode-hint-bar")?.getBoundingClientRect().height ?? 0;
    const top = px("--titlebar-height") + modeHintHeight;

    setPosition({
      x: Math.max(0, left + (window.innerWidth - left - width) / 2),
      y: Math.max(0, top + (window.innerHeight - top - height) / 2),
    });
  }, [position]);

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    setPosition({
      x: clamp(e.clientX - d.dx, 0, window.innerWidth - d.w),
      y: clamp(e.clientY - d.dy, 0, window.innerHeight - d.h),
    });
  }, []);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    // Left button only, and not when grabbing a button in the header.
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const rect = dialogRef.current?.getBoundingClientRect();
    if (!rect) return;

    drag.current = {
      dx: e.clientX - rect.left,
      dy: e.clientY - rect.top,
      w: rect.width,
      h: rect.height,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLElement>) => {
    drag.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  // The DDObject can vanish underneath us (deleted from the row menu); the store
  // closes the dialog in that case, so this is just belt and braces.
  if (!ddObject) return null;

  const Icon = getDDObjectIcon(ddObject.type);
  const Editor = getDDObjectEditor(ddObject.type);
  // Every edit goes through keepTurnedElementInPlace, so a turned element grows
  // or shrinks in its own frame, as an unturned one does, rather than sliding
  // sideways as its middle moves.
  const update = (patch: Partial<DDObject>) => {
    const current = useStore.getState().ddObjects[ddObjectId];
    if (current) updateDDObject(ddObjectId, keepTurnedElementInPlace(current, patch));
  };

  return (
    <>
      <div className={styles.scrim} />

      <div
        ref={dialogRef}
        className={styles.dialog}
        role="dialog"
        aria-label={`${ddObject.name} properties`}
        style={
          position
            ? { left: position.x, top: position.y }
            : { visibility: "hidden" }
        }
      >
        <div
          className={styles.header}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <Icon size={16} className={styles.headerIcon} />
          <h2 className={styles.title}>{ddObject.name}</h2>
        </div>

        <div className={styles.body}>
          {/* Where the element came from, if it was made in another build: a
              line of its own at the top, with no label, since the sentence
              ("From … in … by …") says what it is. Common to every type, like
              the name, so shown here rather than by each type's editor. */}
          {ddObject.origin && (
            <p className={styles.origin}>{describeElementOrigin(ddObject.origin)}</p>
          )}
          {/* Every DDObject has a name, so the standard handler owns this one —
              unless its type has it edited elsewhere (the build plane's name is
              the build's, edited at the top of the sidebar). */}
          {isNameEditedInPropertiesDialog(ddObject) && (
            <TextField
              label="Name"
              value={ddObject.name}
              onChange={(name) => update({ name })}
            />
          )}
          {/* How far the element is turned on the build plane, common to every
              element that can be moved (see `rotation` in object-types/base.ts). */}
          {isDDObjectSelectable(ddObject) && (
            <NumberField
              label="Rotation"
              unit="°"
              value={ddObject.rotation ?? 0}
              // Either way round, so -90 reads as it was typed.
              allowNegative
              min={-Infinity}
              step={ROTATION_STEP_DEGREES}
              onChange={(degrees) => update({ rotation: storedRotation(degrees) })}
            />
          )}
          <Editor ddObject={ddObject} update={update} />
        </div>

        {elementsOffPlaneCount > 0 && (
          <p className={styles.problem} role="alert">
            {ddObject.id === rootId
              ? elementsOffPlaneCount === 1
                ? "An element no longer fits on the build plane. Make the plane larger to save."
                : `${elementsOffPlaneCount} elements no longer fit on the build plane. Make the plane larger to save.`
              : "This element no longer fits on the build plane. Make it smaller, or move it away from the edge first, to save."}
          </p>
        )}

        {/* The action first and filled, then the way out — every dialog's
            order (see ModalDialog.tsx's ModalButton). */}
        <div className={styles.footer}>
          <button
            className={`${styles.button} ${styles.primary}`}
            onClick={saveProperties}
            disabled={elementsOffPlaneCount > 0}
          >
            Save
          </button>
          <button className={styles.button} onClick={cancelProperties}>
            Cancel
          </button>
        </div>
      </div>
    </>
  );
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(Math.max(v, lo), Math.max(lo, hi));