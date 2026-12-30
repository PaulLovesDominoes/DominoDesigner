[Home](home.md) > [Build Designer](designer.md) > Fall Walls

# Fall walls

A fall wall holds rows of dominoes on a series of long stairs. The top row falls first, and each row knocks over the
row on the step below it, all the way down to the floor.

Each row stands in front of the bottom of the row behind it, so from the front you see only the
top part of each domino. Only the floor row is seen whole.

In the Build Designer, multiple fall walls can be arranged side by side or stacked on top of each other.

## Making a fall wall

Choose **New > Fall Wall** in the toolbar, then drag from left to right along where you want the
front of the walls to stand.

Once added, you can:

-  Click-drag it to move
-  Drag the handles on its left and right sides to add or take away whole walls
    -  The height must be set in the properties dialog
-  Drag the rotation handle to rotate it

Note:  Rotate the view with {{rotate}} to see the walls standing up

## Fall Wall Properties

Double-click the fall wall in the sidebar (or use its three-dot menu) to open its properties.

-  **Domino Size** - What size dominoes are used for the wall, fixed after creation

**Walls:**

-  **Walls wide** - how many walls stand side by side
-  **Walls high** - how many walls are stacked on top of each other

**Each wall:**

-  **Width** - how wide one wall is, from side to side
-  **Stairs** - how many steps one wall has, counting the landing at the top as one of them
-  **Rise** - how high each step is
-  **Tread depth** - how deep each step is, from front to back. It can't be less than the
   thickness of one domino.
-  **Landing depth** - how deep the landing at the top is. It can't be less than the tread depth.

**The dominoes:**

-  **Dominoes per wall** - how many dominoes one wall holds across.
   - Note:  It can be a fraction, for example 25.33, so that every three fall walls, side by side, can fit one more domino.
    -  It can't be more than fit shoulder to shoulder across the wall
    -  If smaller than the wall width, dominoes are centered in the middle of the wall, left to right
-  **Rows**, **Dominoes per row** and **Total dominoes** - worked out for you. There is one row
   for every step of every wall, plus the floor row.

## Coloring a fall wall

Double-click the fall wall to color its dominoes (see [Coloring Dominoes](domino-coloring.md)). 
The view turns to look straight at the front of the walls, the way the audience will see them, and turns back when you click Done or
Cancel.

## Build plans for a fall wall

See [Printing a Build Plan](build-plans.md). For a fall wall:

-  **Row 1 is the top row**, on the topmost landing, and the rows count down to the floor row,
   because fall walls are built from the top down.
   -  Each row's dominoes are counted from its left end.
-  **The Layout**
    -  The thick lines fall at the joins between walls
    -  The thin lines fall every so many rows and dominoes (**Minor rows** and **Minor
       columns**), counted from each join
    -  Breaking on **Major** ends a page only at a join; **Major or minor** lets it end at a thin
       line too
-  **The Sort Plan** starts with row 1, and splits each row into one batch per wall
-  **The CSV** lists the rows from the top, so row 1 is its first row

---

[Home](home.md)
