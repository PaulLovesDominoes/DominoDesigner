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
palette against the inventory — spec §7, and §11's open question — belongs to the code that reads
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

## Testing

`npm run dev` adds two items to the hamburger menu, absent from any production build:
**Reload design (dev)** reads the design and loads it straight back in, and **New design (dev)**
loads an empty one. On the way, Reload sends every element's colors out as color runs and back in
(`passColorsThroughRuns` in `components/HamburgerMenu.tsx`, temporary until Reload goes through a
real file), logging each element's runs to the console and an error if they don't survive the
round trip. Everything a saved file keeps should survive a reload; nothing about the view should.
That includes the saving rule that **colors remembered for dominoes cut off by a shrink are
dropped**: grow the element again after a reload and those dominoes come back unassigned.
