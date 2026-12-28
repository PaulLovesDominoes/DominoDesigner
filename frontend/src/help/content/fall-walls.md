[Home](home) > [Build Designer](designer) > Fall Walls

# Fall walls

A fall wall is a narrow staircase with a row of dominoes standing at the back of every step, and
one more row on the floor in front of it. The top row falls first, and each row knocks over the
row on the step below it, all the way down to the floor.

Each row stands in front of the bottom of the row behind it, so from the front you see only the
top part of each domino. Only the floor row is seen whole.

In the Build Designer, one fall wall is a whole set of walls: a number of walls side by side, and
a number of them stacked on top of each other. Walls that are side by side share one long row of
dominoes on each step. A wall stacked on top carries on the same staircase, so the whole set is
one long run of stairs. It always faces the bottom of the build plane and climbs away from it.

## Making a fall wall

Choose **New > Fall Wall** in the toolbar, then drag from left to right along where you want the
front of the walls to stand. How far you drag sets how many walls wide it is, to the nearest whole
wall.

Once it is made, you can:

-  Click-drag it to move it, by its outline on the floor or by its front
-  Drag the handles on its left and right sides to add or take away whole walls
    -  How many walls high, and the size of each wall, are set in its properties instead
-  Rotate the view with {{rotate}} to see the walls standing up
    -  The **Reset Zoom** button takes you back to looking straight down

## Its properties

Double-click the fall wall in the sidebar (or use its three-dot menu) to open its properties.

-  **Domino Size** - chosen when the fall wall is made, and fixed after that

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

-  **Dominoes per wall** - how many dominoes one wall holds across. It can be a fraction:
   builders often space their dominoes so that several walls side by side hold one more domino
   than the same number of separate walls would.
    -  It can't be more than fit shoulder to shoulder across the wall
    -  The dominoes in a row are the walls wide times this, to the nearest whole domino, centered
       across the walls
-  **Rows**, **Dominoes per row** and **Total dominoes** - worked out for you. There is one row
   for every step of every wall, plus the floor row.

## Coloring a fall wall

Double-click the fall wall (its front, or its outline on the floor) to color its dominoes, just as
for a field (see [Coloring Dominoes](domino-coloring)). The view turns to look straight at the
front of the walls, the way the audience will see them, and turns back when you click Done or
Cancel.

While coloring, each domino is shown as just the part of it that can be seen from the front. You
color what will be seen: the top of each domino, and the whole of the floor row. When you are
done, the colors are on the real dominoes standing on the stairs.

Selecting, painting, copying and pasting, and [mapping an image](image-mapping) all work as they
do on a field. A picture is mapped onto the parts that are seen, so it looks right from the
front. A few things are different:

-  The **arrow keys** follow the rows. Left and right stay in the row, and up and down move up or
   down the stairs.
-  **Expand** is not available, since the parts that are seen already touch
-  **Resize Field** is not available. Change the walls in their properties instead.

## Build plans for a fall wall

See [Printing a Build Plan](build-plans). For a fall wall:

-  **Row 1 is the top row**, on the topmost landing, and the rows count down to the floor row,
   because fall walls are built from the top down. Each row's dominoes are counted from its left
   end.
-  **The Layout** draws each domino as the part that is seen from the front, so the floor row is
   taller than the others
    -  The thick lines fall at the joins between walls, and there are no thin lines
    -  A page ends only at a join between walls, unless you set its break to **Any**
-  **The Sort Plan** starts with row 1, and splits each row into one batch per wall
-  **The CSV** lists the rows from the top, so row 1 is its first row

---

[Home](home)
