# CLAUDE.md — the Build Designer

Guidance for `frontend/src/build-designer/`: the screen where elements are created, placed on the
build plane and painted. The repo-root `CLAUDE.md` covers what is shared across the app — the store
and its slices, the DDObject contract, the clipboard, the platform seam, code style.

## What lives where

| Path | Holds |
|---|---|
| `BuildDesignerScreen.tsx` | the screen's root: its layout, and the one Ctrl-chord keyboard dispatcher |
| `ModeHintBar.tsx` | the strip saying what the armed tool does next; domino coloring mode's Done/Cancel/Help |
| `canvas/` | everything drawn inside the three.js canvas — see *three.js / R3F boundary* |
| `toolbar/` | the toolbar, `ToolButton`, the New Element menu, and `toolConfig.ts`'s list of build tools |
| `sidebar/` | the sidebar: the build's name and ⋮ menu (`BuildHeader`), the element list (`DDObjectsPanel`) and each element's menu |
| `object-types/` | the DDObject types, their registry, and `ddObjectOps.ts`'s hierarchy operations |
| `build-model/` | the design itself as a slice, and reading or loading a whole design — its own `CLAUDE.md` |
| `history/` | the undo/redo slice — see *Undo/redo* |
| `dominoes/` | the per-domino data — its own `CLAUDE.md` |
| `domino-coloring/` | domino coloring mode and everything only it uses — its own `CLAUDE.md` |
| `build-plan/` | the printed plans and CSV export — its own `CLAUDE.md` |

**`canvas/` is a real boundary, not a tidy-up.** Everything in it is a react-three-fiber component
— it returns three.js scene nodes and only works mounted inside `<Canvas>` — and everything outside
it is ordinary page UI. A new canvas tool goes in `canvas/` (or in `domino-coloring/` if it exists
only inside domino coloring mode) and is mounted from `BuildDesignerCanvas.tsx`.

**Domino coloring is hosted, not independent.** The canvas, toolbar and sidebar here mount its
pieces (`DominoColoringTool`, `DominoColoringButtons`, `DominoColorPanel`, the image tools) rather
than `domino-coloring/` owning screen chrome of its own. In the other direction, it reaches back up
only for `toolbar/Toolbar.module.css` and `toolbar/ToolButton.tsx`, the toolbar's look.

**Nothing in `structure-designer/` imports from here, and that is deliberate.** The two designers
are meant to share only a data format, not code. From outside this folder, only `App.tsx`,
`main.tsx`, `store.ts` and its slices, `components/TitleBar.tsx`, `components/PropertiesDialog.tsx`
and `clipboard/` reach in.

## three.js / R3F boundary

`canvas/BuildDesignerCanvas.tsx` is the R3F `<Canvas>`: orthographic, starting top-down,
`frameloop="demand"` (so changes made outside the render loop need `invalidate()` to repaint), and
`flat` (`NoToneMapping`) — the scene is unlit and colours must match their hex values exactly, so
R3F's default film-style tone mapping would only shift them. Note drei's `<OrbitControls>` calls
`invalidate()` on its own `change` event, so ordinary pan/zoom repaints by itself; only imperative
changes you make need an explicit `invalidate()`.

`canvas/Scene.tsx` is the **registry-driven scene walker**: it recurses from `rootId` through
`children` and draws each DDObject with the `modeller` its type declares, skipping types that
declare none.

`canvas/CameraRig.tsx` is the **single bridge** between DOM UI and the three.js camera.

**The view can be turned, so "top-down" is only where it starts.** The camera's up is +Z (set in
`CameraRig`, as in the Structure Designer), Shift+right-drag turns it (`RightDragGesture`), and
`MAX_POLAR_ANGLE` stops short of the horizon so the plane is never seen edge-on or from below.
Every fit (`resetZoom`, `frameDDObject`) puts the camera straight above again. Nothing else needs
the view to be top-down: every pick is a ray hitting a mesh, so selecting, moving and creating work
at any tilt. **Domino coloring is always looked at straight on**: the view can't be turned in the
mode, entering it calls `frameColoringPlane` (straight down for a field, face-on for a heck wall,
level at the front for a fall wall),
and leaving it calls `restoreViewIfTurned`, which puts back the view from before only if entering
had to turn it. The framing follows the coloring plane, so a turned element is shown square to
the screen. **While coloring, `domino-coloring/ColoringCutaway.tsx` cuts a hole through whatever
stands between the camera and the element**, using clipping planes on every material in the
scene; its comment explains how the box-shaped hole is built. Only drawing is cut, not clicks.
The scene is unlit by design, so in a tilted view a box's faces are one flat color
and only the outlines give it shape.

## Selection and direct manipulation

The store holds a single `selectedDDObjectId` (distinct from `activeTool`, the drawing tool).
`canvas/SelectionTool.tsx` is the canvas half and, like `canvas/CreateByRegionTool.tsx`, is **fully
generic** — it manipulates any DDObject the registry reports as selectable-with-a-footprint and
names no concrete type. It arms only for the Select tool with no dialog open, so it and
`CreateByRegionTool` are mutually exclusive.

**An element is clicked on its footprint, and also on a pick plane where it stands off the
plane** (`getPickPlane`: a heck wall's board, the slope of a fall wall's stairs, which in a tilted
view are most of what is seen of them). The pick plane is the coloring plane unless the type
declares `pickPlane`, which a fall wall must: its upright front lies in front of its upper walls,
so a click on them passed over it. So a
drag can start well up off the floor, and every drag therefore measures from where the press's
ray crosses the catch plane's height (`pointAtCatchHeight`), never from where the press landed.
The face's pick plane lets rays through while a drag is under way, or it would block the catch
plane behind it. It does that through its `raycast` method, checked against the drag refs rather
than React state and never by unmounting it, so that a double-click on the face still enters
domino coloring; `PickPlane` says why each alternative failed.

**Every element lies wholly on the build plane.** Creating (`CreateByRegionTool`), moving and
resizing (`SelectionTool`, and domino coloring's `FieldResizeTool`) each check the rectangle the
element would take up in the world (`getDDObjectWorldBounds`, which is `bounds()` turned with
the element), through `resizeHandles.ts`'s `rectLiesWithin`, and refuse anything off the
plane. Clamping the dragged edge is enough for an unturned rectangle but not for a circle, which
grows all round from whichever handle is dragged (the tools pass the handle to `setBounds` for
that), nor for a turned element, whose edges don't run along the plane's.

**A selected element also carries a rotate handle** (`RotateHandleMesh`), above its top edge. The
selection overlay is drawn inside `ddObjectTurnTransform`'s `<group>`, so the handles sit on the
turned element while everything inside is placed in its own unturned frame. A resize drag turns
the pointer's movement into that frame before applying it, then adds `keepTurnedElementInPlace`'s
move so the edge opposite the handle stays put. The angle shows in the mode hint bar while
dragging (`rotateDragDegrees`). The
Properties dialog can't refuse a keystroke the same way, since it previews every edit live, so it
turns Save off instead while an edit has pushed an element off the plane
(`build-model/elementsOnPlane.ts`) — editing the plane's own size included.

**It also carries the build plane's own resize handles**, which behave differently from an
element's in two ways:

- **Nothing is written until the drag ends.** The plane is only outlined at its new size meanwhile
  (with the size in the mode hint bar, through `buildPlaneDragSize`), and `resizeBuildPlane`
  applies it on release. Writing live would make the view jump on every frame, for the reason
  below.
- **The plane's lower-left corner stays at 0,0**, since every position in a build is measured from
  it. Growing or shrinking on the west or south side therefore moves every top-level element the
  other way, each through its own `setBounds` (so a field's anchor, and with it its colors and
  picture, goes along), and the camera pans by the same amount so nothing moves on screen. The
  pan goes through `store.ts`'s `pendingCameraShift`, not the camera bridge, so it lands in the
  same frame as the moved elements; see that field for why. The pure part is
  `build-model/buildPlaneResize.ts`.

## Undo/redo

`history/appStoreSlice.ts` holds a single unified `undoStack`/`redoStack` over a discriminated
`Operation` union (`create` / `delete` / `transform` / `properties` / `addElements` /
`replaceDDObjects` / `dominoColors` / `imageMap`)
— one stack for every change, not a stack per subsystem. Two independent histories can't preserve
true chronological ordering without rebuilding one timeline anyway. (`structure-designer/` keeps a
history of its own, for a different reason: it edits a different document. See its own CLAUDE.md.)

`isDDObjectInUndoHistory(id)` scans both stacks for an operation still referencing a DDObject id.
`dominoes/store.ts` and `dominoes/colorMemory.ts` use it to defer freeing a deleted DDObject's
domino data until its `delete` operation is no longer reachable, so undoing a delete restores
colors instead of resurrecting an object whose data was already collected.

Every variant stores **whole-DDObject snapshots**, never per-field patches: a `fieldElement`'s
counts, size, `position`, anchor and origins are all derived from one another by different write
paths, which makes it far too interdependent to diff and reapply piecemeal.

**The commit points are deliberately not where the data first changes.** `updateDDObject` fires
continuously — once per keystroke in the dialog, once per pointermove frame during a drag — and is
never itself a commit. The real commits are `saveProperties()` (covering both an edit session and
a creation, branching on `creatingDDObjectId`, so a creation records the finished object as one
`create` rather than a chain of edits) and `SelectionTool`'s `endDrag(false)` via `recordTransform`.
`removeDDObject` is the exception, already atomic at both call sites, so it records directly, and
so are `renameBuild`, `renameDDObject` (the sidebar's rename in place), `addElementsToBuild` (an import adding elements) and `resizeBuildPlane`,
each one step. `resizeBuildPlane`'s `replaceDDObjects` entry also records how far it panned the
camera, so undo and redo pan it back and forth with the elements. Both
commit points diff before/after (`ddObjectsEqual`, a `JSON.stringify` comparison — cheap because it
only runs at a commit) and push nothing when nothing changed. Cancel and Escape-mid-drag need no
entries: nothing was pushed for a cancelled session, so there is nothing to invert.

**A paint stroke is the one commit point that separates writing from recording.** It writes on
every frame (the user has to see paint appear under the nib) and records once, at `endDominoStroke`
on pointerup — see `domino-coloring/paint-brush/CLAUDE.md` for how the per-frame operations fold
into the one that lands.

**Re-entrancy is the load-bearing constraint**: applying history must never itself record, or
inverting a `create` would push a `delete` and corrupt the stacks. The fix is a raw/public split,
not a suppression flag — `removeDDObject` is a thin recording wrapper around the non-exported
`applyRemoveDDObject` (and its inverse `applyInsertDDObjects`), both in
`object-types/ddObjectOps.ts`, and `undo`/`redo` call the raw helpers directly. There is no flag
for a future instrumented action to forget to check. This is also why `cancelProperties`'s
discard-a-creation path calls `applyRemoveDDObject` directly: that creation never had a `create`
pushed, so recording a `delete` would leave a dangling operation whose undo would resurrect an
object the user explicitly discarded.

A `delete` stores the whole removed subtree plus the *external* parent and index the subtree's root
sat at — a descendant's parent link is already correct in its own snapshot. Undo splices the root
back in at the original index rather than appending, which is what stops deleting a middle sibling
and undoing it from moving it to the end.

### The domino-coloring barrier

**Undo is clamped while in domino coloring mode.** `enterDominoColoring` stores whatever is then on
top of `undoStack` as `dominoColoringUndoBarrier`, and `undo()` refuses once that same operation is
back on top — so undo inside the mode reaches back only to the state the field was in on entry,
never past it. `exitDominoColoring` clears the barrier. Only undo needs clamping; redo replays
operations already popped in this session. The Undo button disables at the clamp exactly as it
does on an empty stack.

Without this floor, undo from inside the mode would silently walk back through unrelated
DDObject-level history — nothing else stops a `"dominoColors"` op from being undone outside the
mode, and nothing should.

**`cancelDominoColoring` is the barrier's second reader.** Where Done commits, Cancel discards,
restoring the field to its state at entry. `ModeHintBar` confirms first, and only when
`hasOperationsSinceBarrier` says there is something to lose. Its wording says the cancel itself
cannot be undone, which is literal: the in-mode history is truncated rather than inverted. Three
load-bearing parts, each explained where it happens in `cancelDominoColoring` (`store.ts`):

- **The colours and the element come back from a snapshot taken on entry, never by replaying
  undo** until the barrier refuses. Replaying falls short once more in-mode edits have been made
  than the stack keeps, and leaves the field partly painted with nothing to say so. The snapshot is
  the element object plus a copy of its map in color memory, not the live colors, because Resize
  Field can renumber the dominoes in between; see `restoreDominoColorSnapshot`.
- **The picture and its target set are discarded too**, because a picture placed during the
  session is part of what Cancel takes back.
- **The in-mode history is then thrown away rather than inverted.** That is sound only because the
  colours, the element's size and the picture are the only things the mode can change, and all
  three have just been put back by hand — which is what `enterDominoColoring`'s reset of
  `redoStack` secures.

**Resize Field has a barrier of its own** (`fieldResizeSession.undoBarrier`), and
`activeUndoBarrier` is the one answer to which barrier applies: undo, and the Undo button, read
it. Inside Resize Field, undo reaches back only to when resizing started, so it only ever takes
back a size — the one change that sub-mode shows.
