# CLAUDE.md — the build model

Guidance for `frontend/src/build-designer/build-model/`: what a design *is*, as opposed to how it
is being looked at, and the two actions that move a whole design out of the app and back in. The
file format a design is saved in is specified in `notes/Build Model Format.md`; this folder is the
app's in-memory side of it.

## Document state and view state

**Document state** is the design itself, everything a saved file must hold:
- `designDescription`, `ddObjects` and `rootId` in this folder's slice (`appStoreSlice.ts`);
- the domino colors, held in `dominoes/colorMemory.ts` because that store's arrays are changed in
  place rather than copied (see the root CLAUDE.md's *State*).

`nextDDObjectNumber` lives in the slice too, but is not part of the document: the spec has no
counters, so a load works it out afresh from the ids present.

**A build's name is its build plane's name** — the root DDObject's `name` — and is held nowhere
else; `DesignDescription` has no name. `renameBuild` writes it and records a `properties` undo
entry, which it must: undo stores whole DDObjects, so an unrecorded rename would be put back by
undoing an earlier resize of the plane. The file's `description.name` is a copy, written from the
root and given back to it on reading.

**View state** is everything else in the app: selections, domino coloring mode, the properties
dialog, the camera, undo/redo, the pictures laid over elements, the tools and their settings.

**The rule between them runs one way: view state may refer to the document, by element id, and the
document never refers to view state.** `selectedDDObjectId` pointing at an element is fine; an
`isSelected` flag *on* an element would not be — it would be saved with the design, recorded by
undo (which snapshots whole DDObjects), and carried along by copy and paste. Anything that changes
when the design is merely looked at differently belongs outside the elements, keyed by their ids.

`BuildModel` (`object-model.ts`) gathers the document state into one value.
`readBuildModel` produces one and `loadBuildModel` consumes one; everything that saves,
exports, imports or opens a design goes through those two.

## A loaded design's colors are this app's inventory numbers

A `BuildModel`'s color ids are the app's own inventory numbers, with the hidden flag on top,
exactly as the dominoes hold them. `loadBuildModel` does no palette work. Matching a file's
palette against the inventory (spec §4.6, `file/matchPalette.ts`) belongs to the code that reads
the file, and is done *before* the load. That is also why the color clipboard stays valid across a
load: every design in the app refers to the one inventory, which belongs to the user rather than to
any design.

## Loading resets everything except a named list

`loadBuildModel` builds the new state from `api.getInitialState()` — zustand's record of every
value the store started with — then carries over the keys in `KEPT_ACROSS_DESIGN_LOAD`, then puts
the new design on top. That one write empties undo/redo, clears every selection, leaves domino
coloring mode, closes the dialogs and drops the pictures.

**The list says what survives, not what to reset, because the two fail differently.** A key left
off this list merely resets, which is visible and harmless. A key left off a list of things to
reset would carry an element id from the old design into the new one, where the same id may well
name a different element, and nothing would say so. Add a key only if it means the same thing
whichever design is showing. **`cameraApi` must stay on it**: the canvas registers the camera
bridge once, when it mounts, and resetting it to null leaves the camera unreachable.

## Two load-bearing details of the load

- **The three per-domino stores are emptied completely before the swap** — `dominoes/store.ts`'s
  data, `colorMemory.ts`'s memory and `selectionStore.ts`'s selections. Every design numbers its
  elements from `DDO-1`, so the old design's `DDO-2` and the new one's are different elements under
  the same id, and a field's modeller, when it rebuilds, reads whatever is stored under its id back
  into color memory. Left in place, the old field's colors would appear on the new one. The pruning
  subscriptions in `main.tsx` cannot do this job: they only free an id once it is absent from
  `ddObjects`.
- **Every DDObject is copied on the way in.** A modeller rebuilds its dominoes only when its
  DDObject is a different object from last time, so reloading the very document just read would
  otherwise rebuild nothing into the stores just emptied.

The colors themselves need no route of their own: the load writes them into color memory, and each
modeller's rebuild restores from it through `restoreDominoColors`, exactly as after a resize. For
the same reason `readBuildModel` reads color memory rather than the live domino arrays — memory
exists whether or not the Build Designer is on screen.

## Adding elements is not loading

`addElementsToBuild` puts a file's elements onto the build on screen — the import wizard's "Add
elements to current build". It is the opposite of a load in every way that matters: it keeps all
view state, and it is **undoable**, as one `addElements` history entry. The pure work —
renumbering the incoming elements past the build's counter, re-keying their colors, growing the
plane — is `elementSubtree.ts`'s `mergeElements`, which also builds the new build a *replace* with
an element file loads (`newBuildModelHolding`). Its colors go into color memory before the
elements appear, as a load's do, and the new ids are safe there because the counter only ever
goes up within a session.

## The JSON structure

`file/` turns a `BuildModel` into the JSON structure the spec describes — the object
`JSON.stringify` makes a file's text from — and back. Turning that object into an actual file
(text, download and upload) belongs beside it, in the same folder.

- **`writeBuildModelJson(buildModel, inventoryEntries, kind)`** writes palette numbers that are
  the inventory's numbers at that moment, with a palette recording what each meant. A single
  element is written as a build model of its own (`buildModelForElement`) with `kind` "element".
- **`readBuildModelJson(json)`** checks everything — a file may come from anyone — and throws a
  `BuildFileError` with a message meant for the user. It returns a `BuildModelInPaletteNumbers`:
  the design with its colors still in the *file's* palette numbers.
- **`toInventoryNumbers(read, paletteToInventory)`** then turns those into inventory numbers,
  given a table saying which becomes which. Deciding that table is matching the palette against
  the inventory (spec §4.6), which is deliberately not done here. The in-between type names its
  colors differently from `BuildModel`'s, so it can't be loaded by mistake.
- **`matchPalette.ts`** decides that table in two pure halves, so the import dialog can show the
  result and let the user change it before anything happens:
  `proposeInventoryEntriesForAllPaletteColors` makes the automatic choice, and `buildImportPlan`
  turns the user's final choices into the table and the inventory entries to add. **The inventory is changed before the load, never after**: every number the
  loaded design names must already exist.

**Each element type owns its property fields** — everything but the id, `type`, `typeVersion` and
`name` — through its required `elementStorage` (`object-types/base.ts`), using the checking helpers
in `file/readPropertyFields.ts`. `typeVersion` is "major.minor", with the same rules as the file's
`schemaVersion`: anything newer is refused, an older minor reads as it is (a minor change only
adds fields, and the type supplies their defaults), and an older major goes through the type's
`upgradePropertyFields`. A type's `readPropertyFields` reads exactly what was saved and never
re-derives anything.

`file/buildModelJson.ts` imports nothing but types, and `readPropertyFields.ts` only that file, so
element types can import the helpers without making a loading-order cycle through the registry.
Keep it that way.

## Testing

Import and Export are on the build's ⋮ menu at the top of the sidebar, Export Element on each
element's, a file dropped on the sidebar imports too, and an exported file is indented JSON that can be read as it is
(`file/buildModelFile.ts` has the layout). `npm run dev` also adds **New design (dev)** to the
hamburger menu, absent from any production build, which loads an empty one. Everything a saved file keeps
should survive an export and import; nothing about the view should. That includes the saving rules
that **colors remembered for dominoes cut off by a shrink are dropped** and that **a hidden domino
keeps no color underneath**: after a round trip, regrown dominoes and unhidden ones come back
unassigned.
