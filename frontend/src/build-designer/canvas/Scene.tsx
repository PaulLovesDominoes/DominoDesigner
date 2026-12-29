import type * as THREE from "three";

import { useStore } from "@/store";
import { getDDObjectModeller } from "@/build-designer/object-types/registry";
import type { DDObjectId } from "@/build-designer/object-types/base";

/**
 * The key in a modeller group's `userData` saying which DDObject it draws. Not
 * `ddObjectId`: the domino mesh carries that one, and domino coloring's click
 * finds the mesh by it, so the group must not be found first.
 */
const DDOBJECT_ID_KEY = "drawsDDObjectId";

/**
 * The three.js group holding what one DDObject's modeller draws (not its
 * children's), or undefined if it draws nothing. Used to measure an element
 * as it is actually drawn.
 */
export function findDDObjectGroup(
  scene: THREE.Object3D,
  ddObjectId: DDObjectId,
): THREE.Object3D | undefined {
  if (scene.userData[DDOBJECT_ID_KEY] === ddObjectId) return scene;
  // A depth-first search: each child in turn, stopping at the first match.
  for (const child of scene.children) {
    const found = findDDObjectGroup(child, ddObjectId);
    if (found) return found;
  }
  return undefined;
}

/**
 * Draws one DDObject, then recurses into its children. The modeller comes from
 * the type registry, so a new DDObject type appears on the canvas by declaring a
 * `modeller` — types without one are simply skipped.
 *
 * The modeller goes inside a `<group>` tagged with the DDObject's id. A group is
 * a three.js node that applies its position to everything inside it; this one
 * has none, so it changes nothing drawn, and only lets findDDObjectGroup find it.
 */
function SceneObject({ ddObjectId }: { ddObjectId: DDObjectId }) {
  const ddObject = useStore((s) => s.ddObjects[ddObjectId]);
  if (!ddObject) return null;

  const Modeller = getDDObjectModeller(ddObject.type);
  const children = "children" in ddObject ? ddObject.children : [];

  return (
    <>
      {Modeller && (
        <group userData={{ [DDOBJECT_ID_KEY]: ddObjectId }}>
          <Modeller ddObject={ddObject} />
        </group>
      )}
      {children.map((childId) => (
        <SceneObject key={childId} ddObjectId={childId} />
      ))}
    </>
  );
}

/**
 * The build's contents, traversed from the root BuildPlane down. Must stay
 * inside the <Canvas>: the store subscriptions live here, and R3F's reconciler
 * is what repaints the `frameloop="demand"` canvas when they fire.
 */
export default function Scene() {
  const rootId = useStore((s) => s.rootId);
  return <SceneObject ddObjectId={rootId} />;
}
