[Home](home.md) > [Build Designer](designer.md) > Printing a Build Plan

# Printing a build plan

Build plans are diagrams and instructions for building domino elements in the real world.
They are usually required for large public builds to speed up the time it takes to sort
and set the dominoes.

-  **The Layout** — a picture of the field, one cell per domino, in the colors
   you chose, with a number in each cell saying which color it is.
-  **The Sort Plan** — each row written out as runs of color, like
   "Row 1: White(x14) - Khaki(x1) - White(x15)". For sorting dominoes before they are placed.

Both are printed from the three-dot **⋮** menu in the sidebar (hover over the element in the left-hand sidebar).

## The Layout

### Colors and numbers

To improve readability, colors on paper are also printed with a number. The first page of the document shows a legend mapping numbers to colors, color names, and quantity required.

### Marking out distances

For some elements, the legend page will list distances you can mark on the floor with a ruler before you build,
so the build doesn't drift as you go. Choose **English** (inches, to the nearest 1/8) or
**Metric** (centimeters, to the millimeter) in the layout dialog.

-  **For a field** the dimensions mark how far each row is from the top row, from domino to domino, divided into groups with '||'.
-  **For a circle field** the dimensions mark how far each circle is from the middle. A `||` comes after every fourth circle.

### Row and column numbers

The **Row and column numbers** check box will show row and column headers on your layout. This is almost always a good idea.

### Plan dividers

**Major** divisions get a thick line, **minor** divisions a thin one.
-  The major division is often set to your domino template size, for the horizontal (domino) dimension.

### Pages

**Pagination** offers three ways to decide how much goes on a sheet:

-  **Paginate Automatically** works it out for you. It tries to break on major or minor divisions and tries to fit as much on a page as possible.
-  **Paginate Manually** lets you set rows and dominoes per page yourself.
-  **Fit to Pages** lets you say how many pages wide and long you want, and sizes
   the dominoes to suit. Pages are then **filled from left to right** — as many
   dominoes on each sheet as will fit while still breaking on major or minor divisions.

With either of the last two, if what you ask for would print numbers too small to
read, the dialog says so and tells you what would fit — but it still prints.

**Break rows on** and **Break columns on** control where a page is allowed to
end. Pages break on major divisions by default for columns, so a template is
never split across a page turn, and on either kind of division for rows.

Each page is labeled with its X:Y page number and which rows and columns of dominoes are on it. For example:

    Page 1:2 — Rows 1-10, Columns 49-96

Dominoes are always the same size on every sheet, so pages can be laid out or
taped together and will line up.

## The Sort Plan

Rows are numbered in build order based on the type of element, where row 1 is the first row to be set. Simple fields are 1 at the top. Circles are 1 at the middle. Heck walls are 1 at the bottom. Fall walls are 1 at the top.

Turn **Batching** on to break each row into template batches. The batch count
starts again at the beginning of every row, since a template is loaded one row at
a time. A run that crosses a boundary is split, with both halves keeping their
color name:

    Row 1: White(x14) - Khaki(x1) - White(x5) || White(x10) - Light Gray(x1) ...

Pages are worked out from how much text actually fits, and a row is never split
across a page.

Batches for fall walls are automatically split by fall wall (e.g. if your fall wall can hold 25 dominoes, then the batches will be in groups of 25).

## Circle fields

A circle field's plans work a little differently (see [Circle Fields](circle-fields.md)):

-  Each row is a **circle**, numbered from 1 in the middle, and starting at its bottom domino
-  **Pages** chooses how the Layout is printed:
    -  **One page** prints the whole field on a single sheet
    -  **Four quarter pages** prints one quarter circle per sheet, so the dominoes can be printed
       larger. All four use the same size, so the sheets line up.
    -  **Automatic** prints on one page while the numbers can still be read there, and in
       quarters when they can't
-  On quarter pages, the circles are numbered along each quarter's two straight sides. The
   whole-field page has no row or column numbers.
-  The Sort Plan's batches are one per quarter circle, starting at the bottom (going counter-clockwise), instead of a
   template size

## Heck walls

A heck wall is built from the bottom up, so its plans count that way (see [Heck Walls](heck-walls.md)):

-  **Row 1 is the bottom row**, standing on the trigger board, in the Layout, the Sort Plan and
   the CSV.
-  The Layout draws each domino lying flat, as it sits on the board, staggered into a brick-like pattern.
-  Because of the stagger, a column's dominoes stand in two places along the rows, and its
   number is printed over both.
   -  For example, the column numbers across the top read 1, 2, 2, 3, 3, and so on.

## Fall walls

A fall wall is built from the top down, so its plans count that way (see [Fall Walls](fall-walls.md)):

-  **Row 1 is the top row**, on the topmost landing, and the rows count down to the floor row, in
   the Layout, the Sort Plan and the CSV
-  The Layout's thick lines fall at the joins between walls, so there are no major divisions to
   set.
   -  **Minor rows** and **Minor columns** set the thin lines, counted from each join.
   -  **Major** ends a page only at a join, **Major or minor** at a join or a thin line.
-  The Sort Plan splits each row into one batch per wall

## Hidden dominoes

A hidden domino means no domino stands in that spot. In the Layout it is drawn as
an empty cell, so you can see the hole in the grid. In the Sort Plan it is
written as `skip` — lowercase, so it never reads as a color name.

Gaps count as slots when batching, because an empty slot on the template is still a slot.

## Unassigned dominoes

Dominoes you have not given a color yet are printed as a color called
**Unassigned**, in the same gray they show on the build plane, numbered **0** and
listed first in the legend. 