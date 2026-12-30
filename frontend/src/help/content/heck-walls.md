[Home](home.md) > [Build Designer](designer.md) > Heck Walls

# Heck walls

A heck wall is a big board leaning back a little from upright, with dominoes lying flat against
its face in a checkerboard pattern. The bottom row stands on a trigger board along the bottom of
the board. Pull the trigger board away and the whole wall slides down.

## Making a heck wall

Choose **New > Heck Wall** in the toolbar, then drag from left to right along where you want the
front of the wall to stand. How far you drag sets the board's width.

Once it is created, you can:

-  Click-drag it to move it, by its outline on the floor or by the board itself
-  Drag the handles on its left and right sides to make the board wider or narrower
    -  The board's height and tilt are set in its properties

Note:  Rotate the view with {{rotate}} to see the wall standing up

## Its properties

Double-click the heck wall in the sidebar (or use its three-dot menu) to open its properties.
Every length is measured along the face of the board, just as you would measure the real one.

**The board:**

-  **Domino Size** - The size of the dominoes to be placed on the wall, fixed after creation
-  **Board width** and **Board height** - the size of the board's face
-  **Gap to floor** - how far the bottom of the board is above the floor, measured up the slope
-  **Trigger board height** - The width of the trigger board, e.g. the height from the floor
-  **Tilt from vertical** - how far the board leans back from upright, in degrees
-  **Buildable height** - worked out for you: the part of the board above the trigger board, which
   is the board height plus the gap to the floor, minus the trigger board height

**The dominoes:**

-  **Overlap** - how far each domino rests on each of the two dominoes below it. It starts at the
   thickness of one domino.
-  **Fill the board** - when checked, as many rows and dominoes as fit are laid out for you, and
   the pattern is centered across the board
-  When **Fill the board** is unchecked, you choose the counts yourself:
    -  **Rows** - how many rows there are
    -  **Dominoes per row** - how many checkerboard dominoes are in the bottom row
    -  **Plus one for odd row end support** - see below
    -  None of these can be raised past what fits on the board
-  **Dominoes in each row** and **Total dominoes** - worked out for you

### How the rows end

Rows are counted from the bottom, so row 1 stands on the trigger board. The even rows (2, 4, 6...)
sit half a step over, each domino bridging a gap in the row below, and they start with an extra
domino at the left end so the row above has something to rest on there.

The right side can end in two ways:

-  **Without odd row end support**, the odd rows (1, 3, 5...) end with a gap and then a
   checkerboard domino, and the even rows get an extra end domino on the right too. Even rows
   then hold one more domino than odd rows.
-  **With odd row end support**, the odd rows end with an extra domino right beside their last
   one, and the even rows end with a checkerboard domino. Every row then holds the same number.

With **Fill the board** checked, whichever of the two fits the board more fully is chosen for you.

## Coloring a heck wall

Double-click the wall (its board, or its outline on the floor) to color its dominoes (see [Coloring Dominoes](domino-coloring.md)). The view turns to face the wall straight
on, and turns back when you click Done or Cancel.

## Build plans for a heck wall

See [Printing a Build Plan](build-plans.md). For a heck wall:

-  **Row 1 is the bottom row**, standing on the trigger board
   -  Each row's dominoes are counted from its left end
-  **The Layout**
    -  A column's dominoes stand in two places along the rows, so its number is printed over
       both, and the column numbers read 1, 2, 2, 3, 3, and so on
-  **The Sort Plan** starts with row 1, and batches each row just as it does for a field
-  **The CSV** lists the rows top to bottom, as they look on the wall, so row 1 is its last row

---

[Home](home.md)
