[Home](home.md) > [Build Designer](designer.md) > Circle Fields

# Circle fields

A circle field is a set of rings of dominoes, one inside the other, which topple from the middle outward.

## Making a circle field

Choose **New > Circle Field** in the toolbar, then click-drag from the middle of the field
to the outer edge. After it's been created:

-  Click-drag it to move it
-  Drag any of its handles to make it bigger or smaller.

## Circle field properties

Double-click the circle field in the sidebar (or use its three-dot menu) to open its properties.

-  **Domino Size** - specifies what size dominoes are used to make the field. Fixed after creation.
-  **Trigger** - the method for starting the topple in the middle (see below)
-  **Circles** - how many circles there are, counting the first circle of 8
-  **Dominoes added per circle** - how many dominoes are added for each circle (see below)
    -  With **4**, there is one additional domino for every circle quadrant
    -  With **6**, one and a half dominoes are added for every circle quadrant
-  **Total dominoes** and **Outer diameter** - these are automatically worked out for you
-  **Domino spacing** - the space between dominoes around the circle
    -  Use 0 to pack the dominoes around the circle as tight as possible
    -  Circles are spaced from the center to preserve the domino spacing as well as possible
-  **Trigger line spacing** - the space around the trigger line dominoes which goes to the center
    -  Often wider so the trigger line can't accidentally topple its neighbors
-  **Minimum circle gap** - the least amount of room allowed between one circle and the next

To improve buildability, each circle will grow by 4 or 6 dominoes:
-  Growing by 4 dominoes means adding 1 domino for every quadrant
   - All four directions (north, south, east, and west) from the center will have a straight line of dominoes
-  Growing by 6 dominoes means adding 3 dominoes for each half
   - The north & south directions will have straight domino lines
   - The east & west directions will alternate, from circle to circle, between one domino and two that meet
-  The measurements for the circles from the center are provided on the build plan
   -  So they can be measured and marked on the floor

## Three types of circle triggers

1.  **Domino trigger** - seven dominoes inside the circle of 8 pass the topple from the trigger
   line to the circle of 8
2.  **Lever** - an empty middle for a 3-D printed lever, which the trigger line knocks to start the circle of 8
3.  **Dropped ball or cone** - an empty middle where something is dropped onto the circle of 8.
    - No trigger line comes in, so no wider spaces are kept for one.


## Coloring a circle field

Double-click it to color its dominoes, just as for a field (see
[Coloring Dominoes](domino-coloring.md)). A few things work differently:

-  **Expand** is not available, since the room around each domino changes from circle to circle
-  The **arrow keys** step to the nearest domino in the direction of the arrow:
    -  Up and down move along a circle on its left and right sides
    -  Left and right move from one circle to the next
-  **{{shift}}-arrow** selects every domino inside the box between the two corner dominoes. 
-  Copying colors from a field and pasting them onto a circle field wraps the pattern around
   the circle

## Build plans for a circle field

See [Printing a Build Plan](build-plans.md). For a circle field:

-  Each row of the plans is one **circle**, numbered from 1 in the middle
    -  With the domino trigger, Circle 1 is the seven trigger dominoes
-  Each circle starts at its bottom domino and goes counterclockwise around
-  **The Layout** prints the whole field on one page, or one quarter circle per page so the
   dominoes print larger.
    -  On quarter pages, the circles are numbered along each quarter's two straight sides
-  **The Sort Plan** splits each circle into four batches, one per quarter, starting at the
   bottom
-  The Layout's first page lists the **circle dimensions** - how far each circle is from the
   middle - so you can mark them on the floor with a ruler before you start building

---

[Home](home.md)
