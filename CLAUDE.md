# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**To prevent bloat, this file should be used for wide-scale information.**

Local information which is only appropriate to a single file should be put in comments in the source code itself. Information about a single subsystem should be put in the CLAUDE.md file within the sub-system's folder's nested CLAUDE.md (see below).

Over time, this CLAUDE.md file should be scrubbed of all localized information.

**To prevent bloat, do not include historical decisions.**

Specificaly, do not include any old, abandonded decisions from planning phases. Only document the "as is" system.

## Commands

All frontend work happens in `frontend/` (there is no root-level `package.json`):

```
cd frontend
npm install
npm run dev      # Vite dev server with hot reload, http://localhost:5173
npm run build    # tsc --noEmit && vite build  -> frontend/dist
npm run preview  # serve the built dist locally
npm test         # run the unit tests once
npm run test:watch  # rerun them on every save
```

`npm run build` type-checks before bundling, test files included, so it is the single command that
catches every type error. For a faster check without bundling, `npx tsc --noEmit`.

**Unit tests use Vitest**, configured in the `test` section of `vite.config.ts`, so tests see the
same `@/` alias and `__APP_VERSION__` as the app. A test sits beside the code it covers as
`name.test.ts` and imports `describe`/`it`/`expect` from `"vitest"` explicitly (no globals). Tests
run in plain Node with no browser, so they suit logic rather than components. `src/testSetup.ts`
loads the store before every test file, because the store and the element registry import each
other and only the app's own loading order works — see its comment.

**There is no linter configured** — no eslint. Do not invent a command for one. Verification is
`npm run build`, `npm test`, and exercising the app in the dev server.

### Never edit a source file through the shell

Use the editing tools. **PowerShell in particular will corrupt a file it round-trips**, because `Get-Content`/`Set-Content` (and `Out-File`) disagreeing about text encoding. Also Powershell 5.1 reads a file with no BOM as ANSI, when writing back as utf8 em-dash on disk becomes `â€"`. Also do not "git checkout" to repair it (that erases all uncommitted changes).

### Serving the Production Build Through FASTAPI server

```
cd frontend && npm run build
cd ../server && pip install -r requirements.txt
python -m uvicorn main:app --reload   # or server.bat, from the repo root
                                      # -> http://127.0.0.1:8000
```

### Deploying

The built frontend is published to Firebase Hosting at https://domino-designer.web.app, from the
laptop. It needs the Firebase CLI (`npm install -g firebase-tools`) and a one-time `firebase login`.

```
deploy.bat           # the live site; refuses if the working tree is dirty
deploy.bat preview   # a temporary URL, expiring in 7 days; a dirty tree is fine
```

`firebase.json` and `.firebaserc` at the repo root configure it, and `frontend/dist` is what gets
uploaded. `deploy.bat` is a launcher; the script itself is `deploy.ps1`, in PowerShell because
batch eats the percent signs in git's `--pretty` format strings. Three things about it are
load-bearing:

- **The script pins `VITE_ENABLE_STRUCTURE_DESIGNER=false` in the environment**, which Vite ranks
  above every `.env` file — including a personal `.env.local` turning the unfinished screen on for
  local work. That is what stops it reaching the published site by accident.
- **`index.html` is served `no-cache`, `/assets/**` `immutable`.** Vite puts a content hash in every
  asset filename, so those files can be cached forever, and a deploy takes effect the moment the
  uncached index.html is fetched again. Letting index.html be cached instead is how a browser ends
  up asking for a bundle that no longer exists.
- **There are no rewrites**, because screens are a store registry rather than URLs. The site is one
  page and every other path is a genuine 404.

A live deploy labels its release with the app's version and the commit it was built from
(`v<version> <short hash>`), so the Firebase console's release list lines up with both and a
rollback is one click.

### Version

The app's version is the `version` field of `frontend/package.json`, and that is the only place it
is written. `vite.config.ts` stamps it into the code as `__APP_VERSION__` (in `npm run dev` and in a
build alike), read through `src/version.ts`; the hamburger menu's About box shows it. Changing the
version is one edit to package.json (plus the two matching lines in package-lock.json). The app is
on the 0.x path for now.

## Where things are documented

This file covers what is shared across the app. Each feature folder carries its own CLAUDE.md,
loaded when you work in it. All paths are under `frontend/src/`.

The app opens on **Home** (the My Builds list), and every other screen is entered from it and
left back to it: the **Build Designer** (where elements are created, placed and then painted,
entered by opening a build), the **Domino Inventory** and the **Structure Designer** (where new
kinds of element are designed). Everything belonging to one screen lives under that screen's
folder; what sits directly under `src/` is shared.

| Folder | Covers |
|---|---|
| `build-designer/` | the Build Designer screen — its canvas, toolbar, sidebar, selection and placement tools, and undo/redo |
| `home/` | the Home screen: the list of stored builds and the way into everything else |
| `storage/` | the IndexedDB database, the storage slice, and the one-tab-at-a-time lock |
| `build-designer/build-model/` | what a design *is* (as opposed to view state), reading a whole design out and loading one in, files, and storing builds in the browser |
| `build-designer/domino-coloring/` | domino coloring mode and the swatch panel — the mode entered by double-clicking an element |
| `build-designer/domino-coloring/image-map/` | laying a picture over an element and mapping its colours |
| `build-designer/domino-coloring/color-distance/`, `…/dither/` | the two registries a mapping run composes |
| `build-designer/domino-coloring/shape-select/`, `…/paint-brush/` | the two families of domino coloring gestures |
| `build-designer/dominoes/` | the per-domino data store, its columns, colour ids and colour memory |
| `build-designer/build-plan/` | the printed layout, sort plan and CSV export |
| `components/` | the properties dialog, the shared property fields, the modal dialogs and `FileDropZone` (a drop target for files, used by Home and the sidebar) |
| `help/`, `icons/` | the help topic system and the hand-drawn icon set |
| `structure-designer/` | the second design surface, deliberately independent of the rest |
| `settings/` | the user's own settings (Your Name), kept in browser storage |

`utils/` holds the small helpers both designers use — `platform.ts`, `RightDragGesture.tsx` and
the colour, CSV, download and unit helpers — plus `orientedRect.ts`, the footprint tests for a
domino turned on the plane, which the Build Designer uses and the Structure Designer could adopt. `form-factors/` is the registry of domino form factors
(pro, mini, plank and so on) and their measurements, read by the inventory and both designers.

## Domain conventions

These are load-bearing for correctness and are easy to get backwards:

- All internal units are **millimeters**, including three.js units (1 unit = 1 mm).
- The build plane lies in **XY** at **z = 0**; its origin (0,0) is the **lower-left corner**,
  extending in +X/+Y.
- Vertical objects (e.g. towers) grow **up into +Z**.
- A `FieldElement`'s `position`/`width`/`height` is its **boundary rectangle**, not the
  bounding box of its dominoes. The dominoes are laid out from `anchorX`/`anchorY` instead, so
  the two can legitimately differ by up to one pitch — see *The field's anchor model*.
- Dominoes are set up **standing**, so a domino's length runs vertically (+Z) and it presents
  only its narrow footprint when viewed from above.
- **An element's dominoes are laid out on its domino surface**, which is the build plane unless
  the type says otherwise (a heck wall's is its tilted board). Positions and orientation (standing,
  sideways or flat) work in that surface's own coordinates, so a type that stands off the plane
  needs no special case downstream.
- **They are colored on its coloring plane**, which is the domino surface unless the type
  declares a plane of its own (a fall wall's dominoes stand on its stairs, but are colored looking
  at its front). **Only the part of a domino seen on that plane is colored**: everything that works
  on what the user sees (selecting, painting, image mapping, the printed Layout) reads each
  domino's *face* there, never its position and footprint. See `build-designer/dominoes/CLAUDE.md`.
- A domino can be **turned on the plane** (a circle field's are), so its footprint is not
  necessarily square to the axes. Its turn is a direction, not an angle; see
  `build-designer/dominoes/CLAUDE.md`, and measure footprints through `utils/orientedRect.ts`.
- **A whole element can be turned on the build plane** (`rotation`, `object-types/base.ts`),
  about the middle of its `bounds()`. Its `bounds()` and every other property stay in its own
  unturned frame, and only the registry turns things into the world (its domino surface,
  `getDDObjectWorldBounds`, `ddObjectTurnTransform`; the maths is `object-types/turnOnPlane.ts`).
  So no type handles its own turn, and build plans, which work in the element's own frame, print
  it unturned. An edit that moves the middle goes through `keepTurnedElementInPlace`, or the
  turned element slides sideways.
- A domino's measurements come from its **form factor** (`src/form-factors/`), and every
  domino-producing element has exactly one. In the Build Designer, ask the element through the
  registry's `getDominoSize(ddObject)` rather than assuming any one size; never hard-code one.
  (See the global code-style rule on not restating constants in comments/docs.) **Names:** the
  code and the build model format say `formFactor` for *which kind* of domino, and keep "size" for its
  measurements in mm; on screen the same thing is called "Size" (the inventory) or "Domino Size"
  (a field's dialog), because "form factor" means nothing to most builders.
- **An inventory color belongs to one form factor, and an element is colored only from its own,
  and only from the build's active colors.** `colorableInventoryEntries`
  (`domino-inventory/object-model.ts`) is the one filter every coloring route reads. Which colors
  are active is the build's to say (`activeColorIds`), not the inventory's. An element's form factor is chosen when it is created and cannot be
  changed afterwards, since its colors would then mean nothing.
- **The inventory has two lists: My Dominoes, the colors the user owns, and Other Dominoes**
  (`InventoryEntry.inOtherDominoes`), the ones they don't — deleted from My Dominoes, left out of
  an uploaded CSV, or brought in by an imported build. An entry in Other Dominoes keeps its number
  and works in builds like any other color. **Nothing moves between the two, or leaves, unless the
  user does it**; in particular nothing is pruned. The one way a color is removed for good is the
  Other Dominoes tab's trash can, and only while no stored build uses it — so every number on a
  stored build is always an inventory entry. That is safe to check there because the Inventory
  screen is reached only from Home, after the open build has been saved. Code meaning "the colors
  the user has" filters with `ownedInventoryEntries`; coloring routes deliberately don't.

## Architecture

### Guiding principle: a componentized, extensible framework

Extensibility is a **first-class architectural goal**, not an eventual refactor. Many new element
types are expected over time, potentially from third-party developers, so any file that must be
edited once per new type is treated as a **source-code configuration bottleneck to be designed
away**.

The pattern — established for DDObject types and intended as the template for future extensible
subsystems (tools, property editors, exporters):

- Each variant lives in **its own module** and is **self-describing**: it exports its data shape
  plus a definition object supplying its metadata and a factory for a default instance.
- A **single registry** file lists the variants. Registration is the only central edit.
- Everything else consumes variants through **registry accessors**, never per-type branching. A
  `switch` on a type discriminant outside a registry is a design smell here.

Prefer extending a registry over adding a central config map or conditional. When adding a new kind
of extensible thing, follow the `build-designer/object-types/` layout rather than inventing a
parallel convention.

### State: one zustand store (plus deliberate exceptions)

`frontend/src/store.ts` holds all app state — screen, menu/help flags, active tool, the DDObject
hierarchy, the properties-dialog state, the camera bridge, and (via slices) each feature's own.
Components subscribe with selectors (`useStore((s) => s.foo)`); non-React code reads imperatively
via `useStore.getState()`.

The store is a plain `create()` with no middleware; saving is done beside it (see *Storage*).
`updateDDObject` is the single write path for DDObject properties — property editors go through it
rather than reaching into `ddObjects` themselves.

**`build-designer/dominoes/store.ts` is the exception that defines the rule.** This store is immutable
copy-on-write; that one is bulk typed arrays mutated *in place*. Mixing the two disciplines would
mean cloning a 100k-element buffer on every domino edit, and snapshotting it for the properties
dialog's rollback. The boundary: **this** store holds identity, layout parameters and UI state;
**that** one holds per-domino columns. The dependency runs one way — `dominoes` imports `store.ts`,
never the reverse.

That bar — *a different mutation discipline* — is the test for earning a store of your own within
the Build Designer. Ordinary copy-on-write state that merely belongs to one feature does **not**
qualify; it becomes a **slice** instead. (`structure-designer/store.ts` is earned a different way:
it is a separate design surface editing a separate document. See its own CLAUDE.md — and don't
generalise that into "a big feature may have a store".)

#### Slices

`store.ts` grew past a thousand lines holding every feature's state inline, so a feature's members
live in an `appStoreSlice.ts` under that feature's own folder while remaining part of the one
`AppState`. Ten exist today (paths under `frontend/src/`; `…/` is
`build-designer/domino-coloring/`):

| Slice | Holds |
|---|---|
| `storage/appStoreSlice.ts` | whether browser storage could be opened, and the last save's problem, if any |
| `settings/appStoreSlice.ts` | the user's own settings: Your Name |
| `build-designer/build-model/appStoreSlice.ts` | the design itself — its description and DDObject hierarchy — with the actions that change the hierarchy, and reading or loading a whole design |
| `domino-inventory/appStoreSlice.ts` | the inventory catalog, its selection and its sort |
| `build-designer/history/appStoreSlice.ts` | `Operation`, the undo/redo stacks, the domino-coloring undo barrier |
| `build-designer/dominoes/appStoreSlice.ts` | the selected swatch and the shortcut buffer, every domino-colour write (including a paint stroke's), select-by-swatch, the Expand toggle, and domino coloring mode's cancel snapshot |
| `…/shape-select/appStoreSlice.ts` | which shape-select gesture is armed, and its hint text |
| `…/paint-brush/appStoreSlice.ts` | which paint brush is armed, and each brush's chosen size |
| `…/image-map/appStoreSlice.ts` | the picture laid over each element, the two image sub-modes' view state, the chosen sampler, metric and dither, which colours a run may pick from and which dominoes it may colour, and the run itself |
| `build-designer/build-plan/appStoreSlice.ts` | which plan's options dialog is open and for which element, and each plan's remembered settings |

What's left in `store.ts` is the state that isn't any one feature's: screen/menu/help, selection,
domino coloring mode, the properties dialog, and the camera bridge.

**Document state and view state.** The design itself is the build-model slice plus the domino
colors in `build-designer/dominoes/colorMemory.ts`; everything else in the store is view state —
how the design is being looked at. View state may refer to the design by element id, never the
reverse, and loading a design resets all view state except a short named list. See
`build-designer/build-model/CLAUDE.md`.

- **`build-designer/object-types/ddObjectOps.ts`** holds the pure hierarchy operations
  (`applyRemoveDDObject`, `applyInsertDDObjects`, `collectSubtree`, `ddObjectsEqual`) that both
  the build-model slice's recording actions and history's `undo`/`redo` need. A neutral module is what lets
  history avoid a value import from `store.ts`, and it makes the raw/public split structural: a
  module that cannot reach an action cannot accidentally record one (see the re-entrancy note under
  *Undo/redo* in `build-designer/CLAUDE.md`).

Screens are a registry, not a router: `ScreenId` -> component in `App.tsx`. **A screen component
lives in its own feature's folder** — `build-designer/BuildDesignerScreen.tsx`,
`home/HomeScreen.tsx`. Screens are reached from buttons on Home and left by the title bar's Home
button; the hamburger menu lists no screens. **The Build Designer is a mode**: it is entered only
by opening a build (`build-model/storage/openBuild.ts`), and its Home button is disabled in domino
coloring mode.

**`SCREENS` is a `Partial` record**, and `App` falls back to Home for a screen with no entry. That
is what lets a screen be removed from a build outright rather than merely having its button hidden
— a hidden button is not a security boundary.

### The DDObject hierarchy and its extensibility contract

The build's contents are a **flat registry of DDObjects indexed by id** with levels and a root ID.

Types live one per folder under `build-designer/object-types/<name>/`, each **self-describing**. Three files for a
drawn type, plus one registry line:

- **`object-model.ts`** — the data `interface` *and* the `DDObjectTypeDefinition` (`base.ts`):
  `icon`/`defaultName`, the `create()` factory, and the wiring of `editor`/`modeller`/`bounds`/
  `createByDrag`. Any pure geometry the type needs lives here too. **How an element is drawn
  onto the plane is the type's**: the placement tool hands `createByDrag` the press and release
  points, and the type says what they mean and what is previewed between them
  (`object-types/creationDrag.tsx`'s `rectangleDrag` is the common case).
- **`editor.tsx`** — the property editor, assembled from the shared inputs in
  `components/PropertyFields.tsx` and hosted by `PropertiesDialog.tsx`. Resolved through the
  registry; **imported by nothing but its own definition module**.
- **`modeller.tsx`** *(drawn types only)* — a component of the DDObject returning three.js scene
  nodes. A **domino-producing** modeller does **not** draw dominoes itself: it decides where they
  go (writing positions into the `dominoes` store) and renders the shared `DominoModeller`, which
  owns the meshes. Declare `bounds(ddObject)` too if the camera should be able to fit or frame it.
  Same import discipline as the editor. `fieldElement/modeller.tsx` is the worked example.

See `build-designer/object-types/registry.ts` for information about how these types are registered and consumed through accessors.

### The Build Designer

The canvas and its three.js boundary, selection and placement, and undo/redo are described in
[`frontend/src/build-designer/CLAUDE.md`](frontend/src/build-designer/CLAUDE.md). Domino coloring
mode, image mapping and build plans each have their own file beneath it — see the table under
*Where things are documented*.

### The clipboard

`clipboard/` is intended to be a **generic subsystem, not a domino feature**

- **Which context handles a command is a registration, not a registry.** See `clipboard/store.ts` for more information.

- **One keyboard dispatcher, in `build-designer/BuildDesignerScreen.tsx`,**

### Keys, clicks and the platform

`src/utils/platform.ts` is the single answer to *which machine is this* (including what browser engine) and *what are the keys called on
it*.

## Current state and direction

Deliberate decisions **not** derivable from the code, which a fresh session could otherwise
"correct" backwards.

- **Storage.** Builds and the inventory are kept in the browser's IndexedDB, opened at startup
  before anything renders (`main.tsx`), so the default inventory is never shown or saved over the
  user's. Saving is a set of store subscriptions beside the store, not middleware: the inventory
  is saved whole (`domino-inventory/inventoryStorage.ts`), a build one element at a time
  (`build-designer/build-model/CLAUDE.md`, *Storage in the browser*). **One tab at a time**: a Web
  Lock (`storage/singleTab.ts`) makes a second tab show a notice instead of the app, since two
  would save over each other. If IndexedDB can't be opened the app still runs, saving nothing,
  and `components/StorageNotice.tsx` says so; it also reports a failed save, including a full disk.
  Undo history and pictures laid over elements are not stored.
- **A field's dominoes are regenerated wholesale** whenever a layout parameter changes, but this
  no longer loses colors: `restoreDominoColors` carries them forward keyed by each domino's stable
  `dominoCellId`, across a resize, a remount, or an undo/redo. A future per-domino delete needs the
  same treatment and gets it from the same registry-driven mechanism.
- **The field's anchor model.** A field is described twice over — physically, and by domino counts
  — reconciled by an *anchor*, not a mode flag. There is no `fixed_size`, and no display-unit
  fields; both went because rounding sizes to friendly units corrupted the counts derived from
  them. Four load-bearing decisions, each of which a fresh session would plausibly undo:

  - **`anchorX`/`anchorY` pin the grid; `position`/`width`/`height` only describe the box.** The
    anchor is the field's creation corner and moves *only* under a whole-field translate, never
    under a resize. `originRow`/`originDomino` count the rows, and dominoes in a row, currently sitting *before* it,
    going negative once the bottom/left edges shrink past it. The grid origin is therefore
    `anchor - origin * pitch`, with exactly one definition — **`gridOriginWorld`**, and
    **`gridBaseLocal`** layering on the half-extents and the `position` subtraction to give the
    row-0/col-0 domino's centre in parent-relative mm. `normalizeField` re-hugs the box to the
    first; `layoutField` places every domino from the second; `snapShapePoint` quantises onto the
    second. Hand-copying that expression a fourth time is how a resize starts moving dominoes.
    This is what lets a resize from *any* edge add or remove rows while every existing domino stays
    put — and, with `dominoCellId` keyed off the same coordinates, keeps their colors attached.
  - **The box is not the dominoes' bounding box.** After a handle-drag the boundary can sit up to
    one pitch from the outermost dominoes — that gap is the room the next row will appear in, and
    it is deliberately visible. Do not re-snap the box to the grid mid-drag. `normalizeField` is
    the *one* place the two are re-hugged, on an editor edit, which is why it re-derives
    `position`.
  - **Growth and shrink are asymmetric, and the near and far edges use different spacing terms.**
    Growth adds a domino only once a full pitch of room exists; shrink drops one the instant the
    boundary cuts into its body. Measuring outwards from the anchor, the last domino needs no
    trailing gap; measuring inwards from the near edge, every domino needs a full pitch. Documented
    at `signedFitCount` and its four call sites. It delegates its growth branch to `fitCount` so a
    field *dragged* to a size and one *created* at that size agree; only its shrink branch is its
    own, and that one deliberately skips `GEOMETRY_EPS`.
- **The field's geometry maths lives in its `object-model.ts`**, so the per-type folder keeps its
  object-model/editor/modeller shape. `modeller.tsx` therefore imports values from
  `object-model.ts` while that module imports the modeller as a value — a cycle that is benign
  *only* because nothing reads across it during module initialisation. **Never call
  `pitchX`/`pitchY`/`fitCount`/`signedFitCount`/`normalizeSize`/`fitCountsThenSize`/
  `normalizeField`/`fieldFromRectangle`/`setBounds` at module scope.** The circle field has the
  same cycle and the same rule for its own geometry.
- **A type's `bounds()` is not the dominoes' bounding box**, and never will be. `bounds()`
  reports the **boundary rectangle**, needs no generated dominoes and is always defined; the two
  are *expected* to differ after a resize by the gap above. Measuring the dominoes instead would
  silently shrink a field's selection overlay onto its dominoes and break `SelectionTool`'s drag
  maths. Only the mode outline measures the dominoes, which it can precisely because it is
  decorative — nothing measures a drag against it.
- **There is one modal shell, `components/ModalDialog.tsx`**, and every modal dialog is built on
  it rather than with its own copy of what it does: its scrim dims the canvas too, it keeps every
  keydown from the window-level handlers behind it (so they can't keep editing the thing being
  asked about) while letting a key pressed inside it reach its own controls first, and Escape or a
  scrim click dismisses it. It is owned by whoever raises it (local state, mounted inline) rather
  than by the store — unlike `PropertiesDialog` there is no shared editing session behind it.
  **Every dialog in the app orders its buttons the same way**: the action first and filled, then
  Cancel, plain, with the keyboard focus on Cancel in a question (`ModalButton`).
  Two dialogs are built on it:
  - **`ConfirmDialog`**, a question or a message: ModeHintBar's Cancel, the image menu's replace
    warning, image mapping's two explanations, the (?) beside a `SelectField`, and the About box.
    Its message may be richer than a string (the About box's links), in which case it takes a
    `label` to be announced by. **Omitting `confirmLabel`/`onConfirm` makes it acknowledge-only**,
    so there isn't a near-identical second component for telling the user something.
  - **`WizardDialog`**, a task in steps, with step tabs and Back/Next/Cancel: the build import.

  `build-plan/BuildPlanDialog.tsx` predates the shell and still has its own copy; see its CLAUDE.md.

## Code style

- Co-located CSS Modules: `Component.tsx` + `Component.module.css`, imported as `styles`.
- Shared design tokens are CSS custom properties (`--color-chrome`, `--color-text-dim`,
  `--color-accent`, `--sidebar-width`, ...) in `src/global.css`. Use them rather than hard-coded
  colors, so new UI matches the existing chrome.
- Icons are React components typed as `RemixiconComponentType` — never string names. Most come
  from `@remixicon/react`; the rest are hand-drawn (`icons/CLAUDE.md`), and the two are
  interchangeable everywhere by design.
- Comments explain *why*, and flag interim decisions ("Stub for v1"). Match that density rather
  than narrating what the code plainly does.

The rules below apply to **code and comments you write or change from now on**. They are not a
licence to reformat what is already here — existing names and comments are worth touching only
when you are editing that code anyway.

- **Write comments in plain language, and say things directly.** Two habits to avoid. First,
  maths and computer-science jargon — *identity*, *idempotent*, *contravariant*, *erasure*,
  *monomorphic* — where an ordinary sentence carries the same meaning; where such a word genuinely
  is the clearest one, explain it in the same sentence the first time a file uses it. Second,
  indirection that makes the reader hold something in their head: "calls the result" forces them to
  work out that the result is a function, where "calls the snap function" just says it.
- **Assume the reader is new to React, react-three-fiber and three.js, and has never written GPU
  code.** That is the actual audience for this codebase's comments and for this file. Say what a
  piece of machinery *is* before saying why it is used: a `<group>` is a three.js node that applies
  its position to everything nested inside it; an *instanced attribute* is one value per copy of a
  repeated mesh, uploaded as an array the GPU indexes by copy number; a *uniform* is one value
  shared by every pixel a shader draws in a pass. `onBeforeCompile`, `depthTest`, `polygonOffset`
  and `raycast` each deserve a clause saying what they do, not just that they are needed. Where a
  comment would balloon, name the concept and point at the section that explains it.
- **Name things in full.** `selectionGestureEvent` over `event`, `snapShapePoint` over `snap`,
  `dominoIndexUnderCursor` over `idx`. Short names are fine only where the line already says what
  the thing is — the `e` of a one-line JSX handler, the `i` of a `for` loop, the `p` of a two-line
  point helper. Anything crossing a function boundary or appearing in an exported signature gets
  the full name.
- **DDObject naming.** Any identifier meaning a DDObject (as opposed to an incidental JS object,
  e.g. three.js `Object3D`) uses the convention: `ddObject`/`ddObjects` for values, `DDObjectXxx`
  for types, `xxxDDObjectXxx` for functions and props (`updateDDObject`, `getDDObjectIcon`). A bare
  `object` should always mean something that is *not* a DDObject.
  **The convention is about what a name *means*, not where it is used.** A general type that a
  DDObject accessor merely returns does not take the prefix — `Bounds`
  ([types.ts](frontend/src/types.ts)) was once `DDObjectBounds`, and the name went wrong the moment
  the same four numbers also described a rubber-band drag, a region drawn to create an element, and
  an image placed over a field. The accessor keeps the prefix (`getDDObjectBounds`) because *it* is
  about a DDObject; the rectangle it returns is not. Per-type union aliases carry the suffix
  (`FieldElementDDObject`). Names already unambiguous through an `Id` suffix (`rootId`, `parentId`)
  are exempt — don't make those stutter.
- **Avoid 'seed' and its variants.** To the project's owner, "seed" belongs to generative
  algorithms that grow large complexity from something small. Use `change`, `initialize`, `set`, or
  `reset` instead.