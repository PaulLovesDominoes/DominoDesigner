import { useEffect, useLayoutEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { useShallow } from "zustand/shallow";
import { Vector3, type OrthographicCamera } from "three";

import { useStore } from "@/store";
import { getColoringPlane, getDDObjectBounds } from "@/build-designer/object-types/registry";
import { surfaceOutward } from "@/build-designer/dominoes/surfaceTransform";
import type { Bounds } from "@/types";
import type { CameraApi } from "@/types";

// Minimal shape of the OrbitControls instance we rely on (avoids a hard
// dependency on three-stdlib's exported types).
interface OrbitLike {
  target: Vector3;
  minZoom: number;
  update: () => void;
}

// Fraction of the viewport a framed coloring plane fills, leaving breathing room
// so its edges aren't flush with the canvas edge. Deliberately only
// frameColoringPlane's: the initial build-plane fit and resetZoom stay edge-to-edge,
// so "Reset Zoom" always lands on exactly the same view.
const FRAME_FILL = 0.92;

/**
 * How small the build plane is allowed to be zoomed down to, as a fraction of
 * the zoom that fits it exactly — so at 0.2 the plane can be shrunk to about a
 * fifth of the viewport before the camera refuses to go further.
 *
 * There used to be no slack at all here: the floor was exactly the fit-the-plane
 * zoom, on the reasoning that nothing worth looking at lies outside the plane.
 * Image mapping made that false. A picture laid over a field is deliberately
 * allowed to hang off the plane, and its resize handles cannot be reached at a
 * zoom that will not go wider than the plane itself.
 *
 * A floor is still kept rather than removed, so the build can't be zoomed away
 * to an unfindable speck.
 */
const MIN_ZOOM_FILL = 0.2;

/**
 * Room above the build plane for the tallest thing an element can stand up into
 * it, in mm. Generous on purpose: nothing standing closer to the camera than its
 * near limit is drawn, so too little room would cut the top off a tall element
 * with nothing to say why.
 */
const HEADROOM_MM = 5000;

/**
 * How far the camera sits from the point it is looking at, for a build plane of
 * a given size. With an orthographic camera this distance changes nothing about
 * how big things look — that is the zoom — but it decides how much of the scene
 * is in front of the camera at all, and it is the radius the camera swings round
 * on when the view is turned.
 *
 * Turned almost edge-on, the near half of the plane comes towards the camera by
 * up to half its diagonal, so the distance has to clear that as well as the
 * headroom; the whole diagonal does both with room to spare.
 */
const eyeDistanceFor = (b: Bounds) => Math.hypot(b.width, b.height) + HEADROOM_MM;

/**
 * How close two lines of sight must be to count as the same direction, as one
 * minus the cosine of the angle between them. Far below any turn the user could
 * make by hand, and far above the tiny tilt OrbitControls keeps a straight-down
 * camera at (see the Z-up comment below).
 */
const SAME_DIRECTION_TOLERANCE = 1e-6;

/**
 * How far frameColoringPlane leans the line of sight off straight down, in
 * radians, to say which way is up on screen. Far too small to see, but larger
 * than the lean OrbitControls makes itself (see the Z-up comment below), so
 * OrbitControls keeps it.
 */
const SCREEN_UP_LEAN_RADIANS = 1e-4;

/** Where the camera was, what it looked at, how far it was zoomed and which way was up on screen. */
interface SavedView {
  position: Vector3;
  target: Vector3;
  zoom: number;
  screenUp: Vector3;
}

/** Which way is up on screen, as a unit vector in the world: the camera's own y. */
const screenUpOf = (camera: OrthographicCamera) =>
  new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

/**
 * Lives inside the <Canvas>. It is the single point where React UI outside the
 * WebGL canvas reaches the three.js camera, registering an imperative
 * `cameraApi` into the store.
 */
export default function CameraRig() {
  const camera = useThree((s) => s.camera) as OrthographicCamera;
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as unknown as OrbitLike | null;
  const invalidate = useThree((s) => s.invalidate);

  const setCameraApi = useStore((s) => s.setCameraApi);
  // The camera fits whatever footprint the root DDObject declares, rather than
  // assuming a BuildPlane. Shallow-compared so the stable-reference property of
  // the old two-scalar subscription survives: renaming or recoloring the plane
  // mints a new root DDObject but shallow-equal bounds, so this effect doesn't
  // re-run and fight the user's zoom.
  const bounds = useStore(
    useShallow((s) => getDDObjectBounds(s.ddObjects[s.rootId])),
  );
  // Only for the diagnostic below; the fit itself never reads the type.
  const rootType = useStore((s) => s.ddObjects[s.rootId].type);

  const didInit = useRef(false);
  const warnedNoBounds = useRef(false);
  // The view as it was on entering domino coloring mode (rememberView), until
  // leaving it uses it up. A ref rather than state, since nothing is drawn from
  // it, and it outlives the effect below re-running on a canvas resize.
  const viewBeforeColoring = useRef<SavedView | null>(null);

  useEffect(() => {
    if (!controls) return;

    // OrbitControls swings the camera around whichever axis the camera calls
    // "up", and three.js defaults that to +Y. This app's world is Z-up: the
    // build plane lies in X/Y and elements stand up into +Z. Left at the
    // default, dragging up and down would roll the scene sideways instead of
    // tipping it away from straight down. With up set to +Z, straight down is
    // the top of the arc the camera travels on, a vertical drag tips towards
    // the horizon, and the controls' maxPolarAngle means what it reads as.
    //
    // Looking exactly straight down along the up axis is the one direction
    // OrbitControls can't turn from, so its update() nudges the camera a
    // millionth of a radian off it, towards -Y. That nudge is also what keeps
    // +Y at the top of the screen when looking straight down, as it always has
    // been here. It is far too small to see.
    camera.up.set(0, 0, 1);

    // A root whose type declares no bounds() can't be framed. Stay usable —
    // leave the camera at its defaults — and say so once (not per resize).
    if (!bounds) {
      if (!warnedNoBounds.current) {
        warnedNoBounds.current = true;
        console.warn(
          `Root DDObject type "${rootType}" declares no bounds(); the camera ` +
            `cannot fit the build area.`,
        );
      }
      return;
    }

    const applyZoom = (zoom: number) => {
      camera.zoom = Math.max(controls.minZoom, zoom);
      camera.updateProjectionMatrix();
      controls.update();
      invalidate();
    };

    const fitZoom = (b: Bounds, fill = 1) =>
      Math.min(size.width / b.width, size.height / b.height) * fill;

    const eyeDistance = eyeDistanceFor(bounds);
    // Everything up to twice the eye distance away is drawn: the far half of a
    // plane turned almost edge-on goes away from the camera by as much as the
    // near half comes towards it.
    camera.far = 2 * eyeDistance;
    camera.updateProjectionMatrix();

    // Keep the camera that far from the point it looks at, along whatever line
    // of sight it has now, so a build plane grown since the last run of this
    // effect is still all in front of it.
    const lineOfSight = camera.position.clone().sub(controls.target);
    if (lineOfSight.lengthSq() === 0) lineOfSight.set(0, 0, 1);
    camera.position.copy(controls.target).addScaledVector(lineOfSight.normalize(), eyeDistance);
    controls.update();
    invalidate();

    // Looks straight down at the middle of `b`, zoomed so it fills the canvas
    // less `fill`'s margin. Straight down whatever way the view was turned, so
    // this is also the way back from a turned view.
    const fitTo = (b: Bounds, fill = 1) => {
      const cx = b.x + b.width / 2;
      const cy = b.y + b.height / 2;
      camera.position.set(cx, cy, eyeDistance);
      controls.target.set(cx, cy, 0);
      applyZoom(fitZoom(b, fill));
    };

    const api: CameraApi = {
      zoomBy: (factor) => applyZoom(camera.zoom * factor),
      zoomTo: (zoom) => applyZoom(zoom),
      resetZoom: () => fitTo(bounds),
      frameColoringPlane: (id) => {
        const ddObject = useStore.getState().ddObjects[id];
        // The plane domino coloring looks straight at: the element's domino
        // surface, or the front of a fall wall.
        const surface = ddObject && getColoringPlane(ddObject);
        if (!surface) return; // a type with no footprint has nothing to frame
        // The middle of the surface, in the world: its corner, plus half its
        // width across and half its height up.
        const center = new Vector3(surface.origin.x, surface.origin.y, surface.origin.z)
          .addScaledVector(
            new Vector3(surface.across.x, surface.across.y, surface.across.z),
            surface.width / 2,
          )
          .addScaledVector(
            new Vector3(surface.up.x, surface.up.y, surface.up.z),
            surface.height / 2,
          );
        // The camera sits straight out from the surface, looking back at its
        // middle. For the build plane that is straight down, as fitTo does.
        //
        // Which way is up on screen: the camera keeps +Z as its up (see the top
        // of this effect), and three.js puts the part of +Z that lies across
        // the screen at the top. For a wall, that part is the surface's own up.
        // Looking straight down there is no such part, so the camera is moved
        // a hair towards the surface's bottom edge. Its line of sight then
        // leans very slightly towards the surface's up, which puts that at the
        // top of the screen, and OrbitControls keeps it there. For a field
        // that isn't turned, this is the same lean OrbitControls makes itself.
        const up = new Vector3(surface.up.x, surface.up.y, surface.up.z);
        camera.position
          .copy(center)
          .addScaledVector(surfaceOutward(surface), eyeDistance)
          .addScaledVector(up, -eyeDistance * SCREEN_UP_LEAN_RADIANS);
        controls.target.copy(center);
        applyZoom(
          fitZoom({ x: 0, y: 0, width: surface.width, height: surface.height }, FRAME_FILL),
        );
      },
      rememberView: () => {
        viewBeforeColoring.current = {
          position: camera.position.clone(),
          target: controls.target.clone(),
          zoom: camera.zoom,
          screenUp: screenUpOf(camera),
        };
      },
      restoreViewIfTurned: () => {
        const saved = viewBeforeColoring.current;
        viewBeforeColoring.current = null;
        if (!saved) return;
        // The two lines of sight, each from the point looked at towards the
        // camera, as unit vectors. Their dot product is the cosine of the angle
        // between them, which is 1 when they point the same way. Which way is up
        // on screen is compared too, since coloring a turned field looks
        // straight down as before but turns the picture round.
        const savedLineOfSight = saved.position.clone().sub(saved.target).normalize();
        const currentLineOfSight = camera.position.clone().sub(controls.target).normalize();
        const sameLineOfSight = savedLineOfSight.dot(currentLineOfSight) > 1 - SAME_DIRECTION_TOLERANCE;
        const sameScreenUp = saved.screenUp.dot(screenUpOf(camera)) > 1 - SAME_DIRECTION_TOLERANCE;
        if (sameLineOfSight && sameScreenUp) return;
        camera.position.copy(saved.position);
        controls.target.copy(saved.target);
        applyZoom(saved.zoom);
      },
    };

    setCameraApi(api);

    // The zoom-out floor: some way past the bounds filling their constrained
    // axis, not exactly at it (see MIN_ZOOM_FILL). Viewport or plane resizes
    // move it too.
    controls.minZoom = fitZoom(bounds) * MIN_ZOOM_FILL;
    if (camera.zoom < controls.minZoom) {
      applyZoom(controls.minZoom);
    }

    // Fit the plane to the view once, as soon as the canvas has a real size.
    if (!didInit.current && size.width > 0 && size.height > 0) {
      didInit.current = true;
      fitTo(bounds);
    }

    return () => {
      setCameraApi(null);
    };
  }, [controls, camera, size, bounds, rootType, invalidate, setCameraApi]);

  // Keep the view up with a change that moved every element in the build's
  // own coordinates (see store.ts's pendingCameraShift). A layout effect runs
  // as part of the same React update that puts the moved elements into the
  // scene, before the canvas can draw another frame — so the scene and the
  // camera move in the same frame, and nothing appears to jump. (An ordinary
  // useEffect may run only after a frame has been drawn.)
  const pendingCameraShift = useStore((s) => s.pendingCameraShift);
  const clearPendingCameraShift = useStore((s) => s.clearPendingCameraShift);
  useLayoutEffect(() => {
    if (!pendingCameraShift || !controls) return;
    // The camera and the point it orbits around move together, so the view
    // slides without turning.
    camera.position.x += pendingCameraShift.x;
    camera.position.y += pendingCameraShift.y;
    controls.target.x += pendingCameraShift.x;
    controls.target.y += pendingCameraShift.y;
    controls.update();
    invalidate();
    clearPendingCameraShift();
  }, [pendingCameraShift, controls, camera, invalidate, clearPendingCameraShift]);

  return null;
}
