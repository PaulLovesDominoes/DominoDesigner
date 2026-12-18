[Home](home) > Domino Inventory

# Domino Inventory

The inventory is the list of domino colors you build with. It has two tabs: **My Dominoes**, the
colors you own, and **Other Dominoes**, colors you don't (see below). Every color you can paint with
in [Coloring Dominoes](domino-coloring), and every color an [image mapping](image-mapping) is
allowed to choose from, comes from these lists.

A fresh inventory starts with eleven common colors so there is something to build with right away.
Change them, delete them, or replace the whole list with your own.

## The table

Each row is one kind of domino you own.

- **Available** — how many you have
- **Color Name** — what you call it
- **Color** — the swatch itself; click it to open the color picker, or type the color's six-digit
  hex value beside it, with or without the "#"
- **Size** — which kind of domino it is: Pro, Centennial, Lion, K-Plank, Plank, Mini or Micro.
  Each size has its own measurements. A color belongs to one size, so if you own red dominoes in
  two sizes, that is two rows. Once a build uses a color, its size can't be changed (hover over it
  to see which builds use it); duplicate the row to use the color with a different size domino.
- **Material / Finish / Brand** — what the dominoes are
- **Shortcut** — up to 3 characters for picking this color from the keyboard. See below.
- **Notes** — anything you want to remember about them

Click any cell to edit it. Changes take effect immediately.

Click a column heading to sort by it, and click the same heading again to reverse the order.
Sorting by **Color** walks the color wheel — blacks, whites and greys first, then the colors in
rainbow order — which is usually a better way to find a color than its name.

## Which colors a build uses

The inventory doesn't decide which of its colors you paint with: each build does. A build has its
own set of **active** colors, chosen in the color swatches while [coloring dominoes](domino-coloring),
so two builds made from the same collection can offer different colors.

A new build starts with every color in My Dominoes active. A color you add to the inventory later
is not active in the builds you already have, until you make it active there.

## Shortcuts

While editing domino colors you can type a color's shortcut instead of hunting for its swatch. A
shortcut is up to 3 letters or digits, and no two colors should share one — if they do, neither can
be reached by typing.

Colors that arrive from an uploaded file without a shortcut are given a unique one automatically.

## Adding and deleting colors

Use **New** to add a color. It arrives at the top of the list, in grey, called "New Color", and
stays at the top however you sort until you rename it — so a new row never hides from you.

To **duplicate** colors, tick their checkboxes and press the copy button. Each copy appears just
below its original with the same name, color and details, but no shortcut and none available. That
is how you get a color in a second size: duplicate it, then change the copy's Size.

To delete, tick the checkbox on each row you want gone and press the trash-can button. The colors
move to the **Other Dominoes** tab, where you can restore them — with their counts — or delete them
for good (see below).

## Changing a color changes your build

The dominoes on your build plane refer to this list rather than keeping their own copy of a color,
so **editing a color** — recoloring "Red" to a different red — immediately recolors every domino
already painted with it, in every build.

This is usually what you want: it means you can adjust a color late in a design and see the whole
build follow.

## Other Dominoes

The **Other Dominoes** tab holds colors you build with but don't own. A color lands there when:

- you delete it from My Dominoes;
- an uploaded inventory file leaves it out;
- an imported build brings in a color you don't have — someone else's, perhaps, or one that
  doesn't exist in the world at all.

A color in Other Dominoes:

- keeps working in your builds, where its swatch is marked with a yellow **OD**, and its name on a
  printed [build plan](build-plans) is followed by "(Other)". Its swatch menu's **Select** finds
  every domino using it, and clicking another swatch repaints them.
- is listed with the builds that use it. From there you can:
  - **Restore** it, putting it back in My Dominoes with the count it had;
  - **Replace in Builds…** — choose a color you own of the same size, and every domino of this
    color, in every build, is repainted with it. This cannot be undone. The color itself stays in
    Other Dominoes;
  - **delete it for good** with its trash can, once no build uses it.

Nothing leaves Other Dominoes by itself: it stays until you restore it or delete it.

## Upload and download

A list of a few hundred colors is easier to maintain in your own spreadsheet, so the inventory can be saved to
a file and read back.

- **Download CSV** writes My Dominoes in the order you are looking at it. Other Dominoes are left
  out.
- **Upload CSV** **replaces the whole Domino Designer inventory.** Before anything changes, a dialog tells you what the file would do — how many colors are arriving, how many keep their identity, and anything it had to skip or repair. Nothing happens until you agree, and it cannot be undone afterwards.

A color that keeps its identity keeps its dominoes: they stay painted. A row keeps a color's
identity when its **id** names that color and the row agrees with it — the same size, and the same
GDCID, or failing that the same name or a very similar color. Otherwise the row is matched by its
GDCID, then its name, then its exact color, and the dialog says why. **An upload never changes a
color's size**: a row is only matched to a color of the same size. A color of yours that isn't in
the file moves to Other Dominoes rather than being lost, and a row matching a color in Other
Dominoes brings it back to My Dominoes. The dialog lists both before you agree.

**A blank cell keeps what you had.** When a row matches one of your colors, any cell left blank —
or any column missing from the file — keeps that color's existing value, so a file holding just
names and counts updates only the counts. A value written in the file always wins. (This also
means a file can't blank a field, such as clearing a color's notes; do that in the table.)

**Keep the id and GDCID columns.** They are what match a row to your color reliably. A file
without them is matched by name and color only, and a color you renamed in your spreadsheet may
be matched to the wrong color, or to none; the dialog warns you when that happens. The safest
way to edit your inventory in a spreadsheet is to download it first, make your changes in that
file, and upload it again.

A **GDCID** names one exact kind of domino — its color, size, material, finish and brand
together. Never copy one onto another row; for a new color, leave it blank and one is made up.

You do not have to write the file yourself from scratch. Only the name and the count are required,
column headings are matched loosely, and a new color with no color value comes in a default gray,
ready for you to pick its color in the app. A file with no **Size** column, such as one saved
before sizes existed, brings each new color in as Pro; colors you already have keep their sizes.
An **Active** column, from a file saved before each build chose its own colors, is ignored.

## Counts are not enforced

Nothing stops you designing a build that needs more dominoes than you own. **Available** is there
for your own planning, and the legend on a printed [build plan](build-plans) tells you how many of
each color the design actually needs.

NOTE:  This is one of the things which will likely change in the future.

---

[Home](home)
