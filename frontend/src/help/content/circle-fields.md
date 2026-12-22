[Home](home) > [Build Designer](designer) > Circle Fields

# Circle fields

A circle field is a set of rings of dominoes, one inside the other. Each domino stands with its
broad face along its circle, so the topple starts in the middle and runs outward.

## Making a circle field

Choose **New > Circle Field** in the toolbar, then press where you want the middle of the field
and drag outward. As many circles as fit inside the circle you drew are made.

Once it is made, you can:

-  Click-drag it to move it
-  Drag any of its handles to make it bigger or smaller. It stays round and keeps its middle where
   it is, adding or removing whole circles as you go.

## Its properties

Double-click the circle field in the sidebar (or use its three-dot menu) to open its properties.

-  **Domino Size** - chosen when the field is made, and fixed after that
-  **Trigger** - how the topple is started in the middle (see below)
-  **Circles** - how many circles there are, counting the circle of 8
-  **Dominoes added per circle** - how many more dominoes each circle has than the one inside it
    -  With **4**, every circle has a domino on all four lines out from the middle
    -  With **6**, every other circle has a space on the left and right lines instead
-  **Total dominoes** and **Outer diameter** - worked out for you
-  **Domino spacing** - the space between two neighbors in a circle, measured at the corners of
   their faces nearest the middle, where they come closest
-  **Trigger line spacing** - the space either side of each circle's bottom domino, which is
   kept wider so the trigger line can't knock its neighbors over early
-  **Minimum circle gap** - the least room between one circle and the next, face to face

When a circle would come closer than the minimum gap to the one inside it, it is pushed outward,
and the extra room goes into the spaces between its dominoes.

## The three triggers

-  **Domino trigger** - seven dominoes inside the circle of 8 pass the topple from the trigger
   line to the circle of 8
-  **Lever** - an empty middle for a lever, which the trigger line knocks to start the circle of 8
-  **Dropped ball or cone** - an empty middle where something is dropped onto the circle of 8.
   No trigger line comes in, so no wider spaces are kept for one.

With the first two, the trigger line comes in from the bottom of the field, and the bottom
domino of every circle stands on it.

## Coloring a circle field

Double-click it to color its dominoes, just as for a field (see
[Coloring Dominoes](domino-coloring)). A few things work differently:

-  **Expand** is not available, since the room around each domino changes from circle to circle
-  The **arrow keys** step to the nearest domino in the direction of the arrow:
    -  Up and down move along a circle on its left and right sides
    -  Left and right move from one circle to the next
-  **{{shift}}-arrow** selects every domino inside the box between the two corner dominoes. The
   box has straight sides, so its edges look a little ragged against the curved circles.
-  Copying colors from a field and pasting them onto a circle field wraps the pattern around
   each circle

## Build plans for a circle field

See [Printing a Build Plan](build-plans). For a circle field:

-  Each row of the plans is one **circle**, numbered from 1 in the middle
    -  With the domino trigger, Circle 1 is the seven trigger dominoes
-  Each circle starts at its bottom domino and goes counterclockwise around
-  **The Layout** prints the whole field on one page, with thin lines along the four lines out
   from the middle
-  **The Sort Plan** splits each circle into four batches, one per quarter, starting at the
   bottom
-  The Layout's first page lists the **circle dimensions** - how far each circle is from the
   middle - so you can mark them on the floor with a ruler before you build
    -  The list starts at the circle of 8, so with the domino trigger its first distance is
       Circle 2's

---

[Home](home)
