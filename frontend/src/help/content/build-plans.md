[Home](home) > [Build Designer](designer) > Printing a Build Plan

# Printing a build plan

A design on the screen still has to be built in the real world. Two printed
documents get you there, and they are used at different times by different
people:

-  **The Layout** — a picture of the field, one cell per domino, in the colors
   you chose, with a number in each cell saying which color it is.
-  **The Sort Plan** — each row written out as runs of color, like
   "Row 1: White(x14) - Khaki(x1) - White(x15)". For sorting dominoes before they are placed.

Both are printed from the **⋮** menu in the sidebar (hover over the field).

## The Layout

### Colors and numbers

To improve readability, colors on paper are also printed with a number. The first page of the document will be a legend mapping numbers to colors, color names, and quantity required.

### Marking out distances

The legend page also lists distances you can mark on the floor with a ruler before you build,
so the build doesn't drift as you go. Choose **English** (inches, to the nearest 1/8) or
**Metric** (centimeters, to the millimeter) in the dialog.

-  **For a field**, the row dimensions: how far each row is from the top row, measured between
   the middles of the dominoes. A `||` marks each place the Layout draws a line between rows.
-  **For a circle field**, the circle dimensions: how far each circle is from the middle, along
   the line straight up from it. A `||` comes after every fourth circle.

### Plan dividers

**Major** divisions get a thick line, **minor** divisions a thin one.
-  Consider using the horizontal (dominoes) divisions to map on to your domino template size

### Pages

**Pagination** offers three ways to decide how much goes on a sheet:

-  **Paginate Automatically** works it out for you. It tries to break on major or minor divisions and tries to fit as much on a page as possible.
-  **Paginate Manually** lets you set rows and dominoes per page yourself.
-  **Fit to Pages** lets you say how many pages wide and long you want, and sizes
   the dominoes to suit. Pages are then **filled from left to right** — as many
   dominoes on each sheet as will fit while still breaking on major or minor divisions.

With either of the last two, if what you ask for would print numbers too small to
read, the dialog says so and tells you what would fit — but it still prints
exactly what you asked for.

**Break rows on** and **Break columns on** control where a page is allowed to
end. Pages break on major divisions by default for columns, so a template is
never split across a page turn, and on either kind of division for rows.

Each page is labeled with its X:Y page number and which rows and columns of dominoes are on it. For example:

    Page 1:2 — Rows 1-10, Columns 49-96

Dominoes are always the same size on every sheet, so pages can be laid out or
taped together and will line up.

## The Sort Plan

Rows are numbered from **1 at the top** (from the bottom for a heck wall), and
read left to right — the same numbering the Layout's page headers use.

For a fall wall, batching splits each row into one batch per wall, instead of a template size.

Turn **Batching** on to break each row into template batches. The batch count
starts again at the beginning of every row, since a template is loaded one row at
a time. A run that crosses a boundary is split, with both halves keeping their
color name:

    Row 1: White(x14) - Khaki(x1) - White(x5) || White(x10) - Light Gray(x1) ...

Pages are worked out from how much text actually fits, and a row is never split
across a page.

## Circle fields

A circle field's plans work a little differently (see [Circle Fields](circle-fields)):

-  Each row is a **circle**, numbered from 1 in the middle, and starting at its bottom domino
-  The Layout prints the whole field on one page, so there are no dividers or page settings
-  The Sort Plan's batches are one per quarter circle, starting at the bottom, instead of a
   template size

## Heck walls

A heck wall is built from the bottom up, so its plans count that way (see [Heck Walls](heck-walls)):

-  **Row 1 is the bottom row**, standing on the trigger board, in the Layout, the Sort Plan and
   the CSV. The Layout still prints the bottom row at the bottom of the page.
-  The Layout draws each domino lying flat, as it sits on the board
-  Its rows are staggered like bricks, so the Layout draws lines between rows only, and a page
   may end after any domino. The column settings are hidden.
-  There are no row dimensions to mark out
-  The CSV lists the rows top to bottom, as they look on the wall, so row 1 is its last row

## Fall walls

A fall wall is built from the top down, so its plans count that way (see [Fall Walls](fall-walls)):

-  **Row 1 is the top row**, on the topmost landing, and the rows count down to the floor row, in
   the Layout, the Sort Plan and the CSV
-  The Layout draws each domino as the part that is seen from the front, so the floor row is
   taller than the others
-  The Layout's thick lines fall at the joins between walls, and there are no thin lines, so the
   divider settings are hidden. A page ends only at a join, unless its break is set to **Any**.
-  The Sort Plan splits each row into one batch per wall
-  There are no row dimensions to mark out

## Hidden dominoes

A hidden domino means no domino stands in that spot. In the Layout it is drawn as
an empty cell, so you can see the hole in the grid. In the Sort Plan it is
written as `skip` — lowercase, so it never reads as a color name.

Gaps count as slots when batching, because an empty slot on the template is still a slot.

## Unassigned dominoes

Dominoes you have not given a color yet are printed as a color called
**Unassigned**, in the same grey they show on the build plane, numbered **0** and
listed first in the legend. 