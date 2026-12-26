[Home](home) > [Build Designer](designer) > Heck Walls

# Heck walls

A heck wall is a big board leaning back a little from upright, with dominoes lying flat against
its face in a checkerboard pattern. The bottom row stands on a trigger board along the bottom of
the board. Pull the trigger board away and the whole wall slides down.

In the Build Designer, one heck wall is the whole wall: one board (as wide as all your boards put
together), one checkerboard and one trigger board. It always faces the bottom of the build plane
and leans back away from it.

## Making a heck wall

Choose **New > Heck Wall** in the toolbar, then drag from left to right along where you want the
front of the wall to stand. How far you drag sets the board's width.

Once it is made, you can:

-  Click-drag it to move it, by its outline on the floor or by the board itself
-  Drag the handles on its left and right sides to make the board wider or narrower
    -  The board's height and tilt are set in its properties instead
-  Rotate the view with {{rotate}} to see the wall standing up
    -  The **Reset Zoom** button takes you back to looking straight down

## Its properties

Double-click the heck wall in the sidebar (or use its three-dot menu) to open its properties.
Every length is measured along the face of the board, just as you would measure the real one.

**The board:**

-  **Domino Size** - chosen when the wall is made, and fixed after that
-  **Board width** and **Board height** - the size of the board's face
-  **Gap to floor** - how far the bottom of the board is above the floor, measured up the slope
-  **Trigger board height** - how far the trigger board reaches up the face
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

Double-click the wall (its board, or its outline on the floor) to color its dominoes, just as
for a field (see [Coloring Dominoes](domino-coloring)). The view turns to face the wall straight
on, with its bottom row at the bottom, and turns back when you click Done or Cancel.

Selecting, painting, copying and pasting, and [mapping an image](image-mapping) all work as they
do on a field. A few things are different:

-  The **arrow keys** follow the rows. Left and right stay in the row, and up and down move up or
   down the wall to the nearest domino above or below.
-  **Expand** is not available, since the rows already touch
-  **Resize Field** is not available. Change the board's size in its properties instead.

## Build plans for a heck wall

See [Printing a Build Plan](build-plans). For a heck wall:

-  **Row 1 is the bottom row**, standing on the trigger board, in every plan, and each row's
   dominoes are counted from its left end
-  **The Layout** draws each domino lying flat, as it sits on the board, with row 1 at the bottom
   of the page
    -  Because the rows are staggered like bricks, it draws lines between rows only, and a page
       may end after any domino
-  **The Sort Plan** starts with row 1, and batches each row just as it does for a field
-  **The CSV** lists the rows top to bottom, as they look on the wall, so row 1 is its last row

---

[Home](home)
