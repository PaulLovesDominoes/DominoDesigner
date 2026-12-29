import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";

import RightDragGesture from "../../utils/RightDragGesture";
import { WHEEL_ZOOM_SPEED } from "../../utils/platform";
import Scene from "./Scene";
import CameraRig from "./CameraRig";
import CreateByRegionTool from "./CreateByRegionTool";
import SelectionTool from "./SelectionTool";
import DominoColoringTool from "@/build-designer/domino-coloring/DominoColoringTool";
import ImageMapModeller from "../domino-coloring/image-map/modeller";
import ImageTransformTool from "../domino-coloring/image-map/ImageTransformTool";
import FieldResizeTool from "../domino-coloring/FieldResizeTool";
import ColoringCutaway from "../domino-coloring/ColoringCutaway";
import { useStore } from "../../store";

/**
 * How far the view may be tipped away from straight down, in radians: a quarter
 * turn, all the way to the horizon, so a build can be seen dead level from the
 * side. It never gets underneath the plane.
 *
 * The price is paid only near the bottom of the range. Every click on this
 * canvas is a ray meeting something lying on the build plane, and a ray meeting
 * the plane almost edge-on lands a long way off for a small movement of the
 * pointer — exactly edge-on it doesn't meet the plane at all. So clicking,
 * dragging and creating grow unreliable as the view nears level, and stop
 * working at level. That is a view for looking, not for editing.
 */
const MAX_POLAR_ANGLE = Math.PI / 2;

/**
 * The designer canvas. Orthographic, 1 three.js unit = 1 mm, opening on a
 * straight-down view. Controls: mouse wheel zooms, right-drag pans, and
 * Shift+right-drag turns the view to look at the build in 3D (the left button is
 * reserved for tools). Domino coloring mode is always flat: it frames its
 * element straight on and switches turning off.
 */
export default function BuildDesignerCanvas() {
  return (
    <Canvas
      orthographic
      frameloop="demand"
      // This scene is flat-shaded and unlit (no lights, meshBasicMaterial
      // everywhere) and colors must match their hex values exactly (e.g. the
      // inventory swatches), so R3F's default ACESFilmicToneMapping — meant
      // for physically-lit HDR scenes — is actively wrong here: its filmic
      // rolloff desaturates and shifts saturated colors like orange even
      // after the sRGB colorSpace fix in dominoes/modeller.tsx. `flat`
      // switches the renderer to NoToneMapping.
      flat
      // Only the first frame's camera: CameraRig moves it to the distance the
      // build plane's size calls for (see eyeDistanceFor) before anything is
      // worth looking at, and sets `far` to match.
      camera={{ position: [0, 0, 10000], near: 0.1, far: 30000, zoom: 0.4 }}
      style={{ position: "absolute", inset: 0 }}
      // A left-click that hits no mesh at all (the dark area outside the build
      // plane) deselects, mirroring a click on the plane's empty surface. Read
      // imperatively so it doesn't re-render the canvas; gated to the select
      // tool with no dialog open, matching SelectionTool's own guard.
      onPointerMissed={(e) => {
        if (e.button !== 0) return;
        const s = useStore.getState();
        if (s.activeTool === "select" && s.editingDDObjectId === null) {
          s.selectDDObject(null);
        }
      }}
    >
      <color attach="background" args={["#14161a"]} />

      <Scene />
      {/* While coloring, cuts away whatever stands between the camera and
          the element being colored. Draws nothing itself. */}
      <ColoringCutaway />

      <CreateByRegionTool />
      <SelectionTool />
      {/* The picture goes under DominoColoringTool so the mode outline, which draws
          with depthTest off, still shows through an opaque one; the transform
          tool goes last of all, since its handles are the topmost thing on the
          canvas whenever it is armed. Like every tool here, all three arm
          themselves and return null otherwise. */}
      <ImageMapModeller />
      <DominoColoringTool />
      <ImageTransformTool />
      {/* Resize Field. Never armed at the same time as ImageTransformTool:
          turning it on leaves Resize and Move. */}
      <FieldResizeTool />

      <ViewControls />

      <CameraRig />
    </Canvas>
  );
}

/**
 * The pan, zoom and turn controls. A component of its own so that entering and
 * leaving domino coloring mode — the one thing that changes them — re-renders
 * only this, not every tool on the canvas.
 */
function ViewControls() {
  // Domino coloring is always done looking straight at the dominoes, so the
  // view can't be turned while it is on.
  const canTurn = useStore((s) => s.dominoColoringId === null);
  return (
    <>
      <OrbitControls
        makeDefault
        enableRotate={canTurn}
        enableDamping={false}
        // Calmed right down on a Mac trackpad, where one flick is a burst of
        // momentum-scroll events — see WHEEL_ZOOM_SPEED.
        zoomSpeed={WHEEL_ZOOM_SPEED}
        // Panning follows the screen rather than the ground, so a drag moves
        // what is under the pointer by the same amount at any tilt.
        screenSpacePanning
        minPolarAngle={0}
        maxPolarAngle={MAX_POLAR_ANGLE}
        // Left is left free for the tools. Right starts as pan and is rewritten
        // on every press by RightDragGesture below.
        mouseButtons={{
          LEFT: undefined,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.PAN,
        }}
      />

      {/* Shift+right-drag turns the view, and plain right-drag pans. It is
          needed in coloring mode too, where nothing turns, and for a different
          reason: with enableRotate off, OrbitControls drops a right-press
          outright whenever ctrl, meta or shift is held, so without this a
          modified right-drag would do nothing. That is how a MacBook trackpad
          pans — Ctrl plus a one-finger drag is its only right-drag. See
          RightDragGesture. */}
      <RightDragGesture shiftRotates={canTurn} />
    </>
  );
}
