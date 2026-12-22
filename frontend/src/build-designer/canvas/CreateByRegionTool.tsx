import { useEffect, useRef, useState } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { useShallow } from "zustand/shallow";

import { useStore } from "@/store";
import {
  createDDObject,
  getDDObjectBounds,
  getDDObjectCreateByDrag,
  type DDObject,
} from "@/build-designer/object-types/registry";
import { startingFormFactor } from "@/domino-inventory/object-model";
import type { Position } from "@/types";
import { rectLiesWithin } from "./resizeHandles";

// Just above the build plane, and the preview just above that, so neither
// z-fights the surface it sits on.
const PICK_Z = 0.5;
const PREVIEW_Z = 1;

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(Math.max(v, lo), hi);

/**
 * Drag-to-place for DDObject types that declare `createByDrag`. Generic on
 * purpose: it knows nothing about the root's concrete type or the type it is
 * placing, only the registry. It owns what every type shares — the press, the
 * drag and the release, both kept on the build plane — and the type decides
 * what the two points mean, what is drawn between them, and the creation patch
 * (see `createByDrag` in object-types/base.ts).
 *
 * Lives inside the <Canvas> because the region has to be read in build-plane
 * millimetres, and a raycast against a plane gives exactly that —
 * `event.point`'s world X/Y are build-plane coordinates, since the plane's
 * origin is the world origin.
 *
 * Drag state is deliberately local: only the finished rectangle ever reaches
 * the store.
 */
export default function CreateByRegionTool() {
  const editing = useStore((s) => s.editingDDObjectId !== null);
  const setTool = useStore((s) => s.setTool);
  const createElement = useStore((s) => s.createElement);
  // Shallow-compared for the same reason CameraRig's identical selector is:
  // getDDObjectBounds allocates a fresh object every call, so a bare selector
  // never returns a referentially stable snapshot and useSyncExternalStore
  // forces a render loop — Maximum update depth exceeded (React #185).
  const rootBounds = useStore(
    useShallow((s) => getDDObjectBounds(s.ddObjects[s.rootId])),
  );
  const invalidate = useThree((s) => s.invalidate);

  // The type to place, or null when the placement tool isn't active. The store
  // already keeps newElementType null unless activeTool is "newElement", so the
  // tool check here is belt-and-braces rather than the thing doing the work.
  const elementType = useStore((s) =>
    s.activeTool === "newElement" ? s.newElementType : null,
  );

  // How the armed type is drawn; undefined when nothing is armed, or the type
  // can't be placed by a drag.
  const createByDrag = elementType ? getDDObjectCreateByDrag(elementType) : undefined;

  // Where the drag began; null means no drag in flight. A ref because
  // onPointerUp must see the value written by onPointerDown in the same gesture,
  // and because Escape clears it synchronously.
  const startRef = useRef<Position | null>(null);
  const [current, setCurrent] = useState<Position | null>(null);

  // The dialog is modeless and the canvas stays interactive above its scrim, so
  // without the `!editing` guard a user could start a second drag behind the
  // open dialog — and the dialog's own Escape handler would fight this one.
  // A root whose type declares no bounds() leaves the tool unable to size or
  // clamp a picking plane, so it stays disarmed too; CameraRig already warns
  // about that condition, so this doesn't need to warn again.
  const armed = !!elementType && !!createByDrag && !editing && !!rootBounds;

  const cancelDrag = () => {
    startRef.current = null;
    setCurrent(null);
    invalidate();
  };

  useEffect(() => {
    if (!armed) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Mid-drag, Escape abandons just the drag and stays in placement mode —
      // clearing the ref is also what makes the pending pointer-up a no-op.
      // Otherwise it leaves placement mode entirely.
      if (startRef.current) cancelDrag();
      else setTool("select");
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [armed, setTool]);

  // Leaving placement mode with a drag half-finished must not strand it.
  useEffect(() => {
    if (!armed && startRef.current) cancelDrag();
  }, [armed]);

  if (!armed) return null;

  // Non-null once `armed` is true (armed requires both).
  const bounds = rootBounds!;
  const { Preview, create } = createByDrag!;

  const at = (e: ThreeEvent<PointerEvent>): Position => ({
    x: clamp(e.point.x, bounds.x, bounds.x + bounds.width),
    y: clamp(e.point.y, bounds.y, bounds.y + bounds.height),
  });

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return; // left button only; right-drag still pans
    e.stopPropagation();
    startRef.current = at(e);
    setCurrent(at(e));
  };

  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!startRef.current) return;
    setCurrent(at(e));
  };

  const onPointerUp = (e: ThreeEvent<PointerEvent>) => {
    const start = startRef.current;
    // No drag in flight means this release follows an Escape — ignore it.
    if (!start) return;

    const drag = { start, end: at(e) };
    startRef.current = null;
    setCurrent(null);

    // Read at the moment of creation rather than subscribed to: neither the
    // inventory nor the remembered form factor changes during a drag.
    const { newElementFormFactor, inventoryEntries } = useStore.getState();
    const patch = create(drag, {
      formFactor: startingFormFactor(newElementFormFactor, inventoryEntries),
      planeBounds: bounds,
    });

    // A new element must lie wholly on the build plane: resizing the plane and
    // keeping elements on it both rely on that. Each type keeps itself on it,
    // so this only catches a type that didn't. Checked on the element the
    // patch makes, so it needs to know nothing about the type.
    const madeBounds = patch
      ? getDDObjectBounds({ ...createDDObject(elementType, "DDO-new"), ...patch } as DDObject)
      : undefined;

    // A drag the type considers too small, or one that wouldn't stay on the
    // plane, is discarded like a cancelled drag: nothing is created and
    // placement mode stays active.
    if (!patch || (madeBounds && !rectLiesWithin(madeBounds, bounds))) {
      invalidate();
      return;
    }

    createElement(elementType, patch, drag);
  };

  const previewDrag = startRef.current && current ? { start: startRef.current, end: current } : null;

  return (
    <>
      {/* Catches the drag across the root's footprint. Transparent rather than
          `visible={false}`, which would opt it out of raycasting entirely. */}
      <mesh
        position={[
          bounds.x + bounds.width / 2,
          bounds.y + bounds.height / 2,
          PICK_Z,
        ]}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        <planeGeometry args={[bounds.width, bounds.height]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* What the type draws between the two points while dragging. */}
      {previewDrag && <Preview drag={previewDrag} planeBounds={bounds} z={PREVIEW_Z} />}
    </>
  );
}
