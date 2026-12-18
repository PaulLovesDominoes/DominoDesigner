[Home](home) > [Build Designer](designer) > Coloring Dominoes

# Coloring dominoes

In this mode you can color dominoes and hide them from the build. This includes:

-  Methods and shapes for selecting and de-selecting dominoes
-  Browsing the domino colors from your inventory that this build uses (its "active" colors)
-  Applying colors to selected dominoes
-  Cut, Copy & paste of domino colors
   -  Including fun ways to tile domino color patterns
-  Undo / redo to return to previous domino colors
-  The ability to "hide" or "unhide" dominoes from the build
    -  Hidden dominoes will not be included in the build output
-  [Mapping an image](image-mapping) onto the dominoes to set their colors automatically
-  Resizing the field without leaving the mode (see below)

To leave domino coloring mode:

-  Click the [Done] button at the top of the build plane window
    .  This saves all your edits
-  Click [Cancel]
    .  This abandons all your edits, including any change to the field's size
    .  Note:  Cancel is un-doable! You will lose all your edits, permanently

## Resizing the field

To make the field bigger or smaller while coloring it, click the **Resize field** button in the
toolbar. Handles appear around the field; drag one to add or remove rows or dominoes.

-  While resizing, everything else is switched off: you can't select or color dominoes until you
   finish. Undo and redo still work, and take back one resize at a time.
-  Your colors are kept. If you shrink the field and then grow it again, the dominoes that come
   back have the colors they had before.
-  Press {{esc}} while dragging to put the field back as it was when you started that drag.
-  When you're done, press {{esc}} or click anywhere outside the field.
-  Changed your mind? Undo takes back one resize at a time.

## The sidebar of color swatches

The sidebar shows the build's active domino colors from your inventory in the element's form
factor — the inventory's **Size** column. A Lion field only offers your Lion colors, because those
are the dominoes it will be built from. The same goes for the shortcut keys, and for pasting: a
pattern copied from one form factor cannot be pasted onto an element of another.

Note that each color swatch also contains a pop-up menu of options for selecting dominoes by color. See below for more information.

### Active and inactive colors

Each build has its own set of **active** colors: the ones its swatches offer. A new build starts
with every color in your inventory active. A build imported from a file starts with the colors it
uses, and adding elements from a file makes their colors active too.

-  To put a color aside, choose **Make Inactive** from its swatch's menu. Dominoes already painted
   that color keep it; the swatch just stops being offered.
-  Below the swatches, under **Inactive Colors**, are the rest of this size's colors, dimmed.
   Click one to make it active again.
-  The **⋮** menu beside that heading changes many colors of this size at once:
    -  **Activate All** makes every color active.
    -  **Deactivate All** makes every color inactive.
    -  **Activate Only In Use** keeps active just the colors your build's dominoes are painted with
       right now, and makes the rest inactive.

Which colors are active is kept with the build. It isn't part of undo, and it isn't written into
an exported file.

### Other Dominoes

A swatch with a yellow **OD** is one of your [inventory](domino-inventory)'s Other Dominoes: a
color you don't own — one you deleted, or one an imported build brought in. It works like any
other color. To find its dominoes, choose **Select** from its swatch's menu, then click the color
you want them to be.

### Setting domino colors - The Basic Method

First, select some dominoes and then use one of the methods below to set the color of the selected dominoes:

1.  Click on a color swatch
    -  The dominoes will be set to that swatch's color
    -  The swatch also becomes your **selected color** - see below

2.  Type the "shortcut" key combination shown on the color swatch
    -  For example, if the blue color swatch shows a "B", then typing "B" will change the color of the selected dominoes to blue
    -  This picks the swatch exactly as clicking it does, including making it your selected color
    -  See "Details on shortcut keys" below for more information

3.  Cut & paste colors from someplace else

### Details on shortcut keys

Shortcut keys allow you to quickly set a domino color by typing the key combination associated with the color.

Type keys until there is only a single color that can match, and that will immediately set the color. Use "space" to select a shorter key combination.

For example, if there are the following colors:
- Simple Blue = "B"
- Sky Blue = "B1"
- Dark Blue = "B2"

Typing "B1" will immediate set the color to Sky Blue.
Typing "B2" will immediately set the color to Dark Blue.
Typing "B" followed by "Space" will set the color to Simple Blue.

Typing "B" by itself will not set a color (it is waiting for either "1", "2" or a space).

Example 2:  If there are the following colors:
-  Purple = "P"

If no other color starts with "P", then typing "P" will immediately set the color to purple (no space bar is required).

## Selecting Dominoes

Selected dominoes are outlined in white.

There are a lot of different ways to select dominoes:
-  By using arrow keys
-  By color
-  By region or shape

For many of these methods, two key combinations are common:
-  Use **{{add}}** to _add_ more dominoes to an existing selection
-  Use **{{remove}}** to _remove_ dominoes from an existing selection

Holding both at once removes, since the two ask for opposite things.

### Selecting single dominoes

-  **Click** - To select a single domino (deselect any already selected)
-  **{{add}} - Click** - To add a single domino to the selection set
-  **{{remove}} - Click** - To take that one domino back out of the selection

### Selecting dominoes with arrow keys

Once a domino is selected, you can use the arrow keys:

-  **Simple arrow keys** (left, right, up, down) selects the domino in the specified direction
    -  All other dominoes are de-selected

-  **{{shift}}-arrow** extends or shrinks the selection in the specified direction
    -  Note:  This only works reliably for single dominoes or a simple rectangular selection

### Selecting dominoes by region or shape

There are multiple ways to select regions of dominoes by shape.

For all of these methods, there are three modes:

-  **Click & drag** - To select a new region of dominoes (deselect any already selected)
-  **{{add}} - Click & Drag** - To add a region of dominoes to the existing selection
-  **{{remove}} - Click & Drag** - To remove a region of dominoes from the existing selection

#### Different shapes to select

There are many different shapes that can be selected. These can be selected with the toolbar buttons at the top of the screen while you are coloring dominoes.

Remember:  All of these methods *start* with *Click & Drag*.

-  **Simple, flat rectangles**
    -  Click and drag to select a rectangular range of dominoes
-  **Circle by radius**
    -  Click and drag from the center of the circle to the perimeter
-  **Circle by diameter**
    -  Click and drag from one side of the circle to the other
-  **Oval**
    -  Click & Drag from one side of the oval to the other to define the main axis
    -  THEN:  Click to determine the width of the oval's perpendicular axis
-  **Triangle**
    -  Click & Drag to define one side of the triangle
    -  THEN:  Click to determine the final point of the triangle
-  **Angled rectangle**
    -  Click & Drag to define one side of the rectangle (can be at any angle)
    -  THEN:  Click to determine the final width and length of the rectangle

### Selecting dominoes by color

Each of the color swatches has a menu which allows for dominoes to be selected by color. These menus contain the following options:

-  **Select** - Select all dominoes of the specified color. Any prior selected dominoes are deselected.
-  **Add Select** - Adds all dominoes of the specified color to the selection set.
-  **Deselect** - All dominoes of the specified color are removed from the selection set.
-  **Deselect Others** - All selected dominoes which are NOT of the specified color are removed from the selection set.
    -  This keeps only the dominoes that are both already selected and of the specified color.

Some ideas on how to use these features:

-  Change colors
    .  For example:  Select all Yellow dominoes and change them to orange
-  Set the background color
    .  For example: Select all "unassigned" dominoes and change their color
-  Select patches of color
    .  Select a rectangular section of dominoes which contains the color patch
    .  Use "Deselect others" to retain only the patch
-  Replacing solid colors with a pattern
    .  Create a pattern and use the "Copy" feature to copy it
    .  Select all of a specific color
    .  Use "Paste" to paste the pattern over that color
-  To merge / replace multiple colors
    .  Use "Add Select" for each color that is to be merged
    .  Click on the new color

### Select All / Select None / Invert Selection

-  **Select all dominoes** - Use {{mod}}+A or the "Select All" toolbar button
-  **Clear all selections** - Press {{esc}} or click someplace empty on the build plane
-  **Invert selection** - Press the "Invert Selection" toolbar button
    -  Selected dominoes become de-selected and vice-versa

## Painting with the Circle and Bar brushes

The two paint brushes at the right-hand end of the toolbar are freehand painting tools.
-  Select a color
-  Select a brush
-  Start painting

Choosing a brush de-selects any selected dominoes, so the color you pick next won't recolor them by
accident.

You can also use brushes to hide dominoes or set them to "unassigned".

Press {{esc}} to return to rectangle select mode.

Also press {{esc}} **before releasign the mouse** if you are painting something and you change your mind. What you painted will be cancelled.

## Copying and pasting colors

Colors can be copied from one group of dominoes to another, including between two
different fields from your build plane.

- **{{mod}}+C**: copy the selected dominoes' colors.
- **{{mod}}+X**: copy them and then clear them to "unassigned"
- **{{mod}}+V**: paste onto the current selection.

There are two ways to paste selected dominoes:

- **Paste onto a single, selected domino**
    - The copied pattern is pasted starting at the selected domino as its upper-left hand corner.
    -  Any dominoes that would fall of the edge of the field are left out
- **Paste into a selected set of dominoes**
    -  The entire set of selected dominoes (and only the selected dominoes) will be filled with copied domino colors
    -  *If the new region is smaller* - dominoes from the copy buffer that don't fit are simply left out
    -  *If the new region is bigger* - The copied domino color pattern is repeated, from left to right and top to bottom, until all of the destination dominoes are filled out

**This is super cool** - You can paste a small set of copied dominoes into a large field, and *your pattern will be repeated*, over and over!
-  It's a great way to "tile" domino patterns across your field

## Miscellaneous Topics

### {{esc}} handling

Press the {{esc}} key, repeatedly, to return the system to its default state.

Pressing {{esc}} multiple times will (in order):

1. Cancel any range (click-drag) or shape selection which is in-progress, or any paint
   stroke in progress
    -  If your shape is not looking like you want, use {{esc}} to cancel it so you can try again
    -  A cancelled paint stroke puts back every domino it had painted
2. De-select all dominoes
    -  This works with a paint brush in hand too, and is how you clear a selection so you
       can see exactly what the nib would paint
3. Return to the default simple Rectangle selection mode, putting away any paint brush
4. Clear any partly-typed color shortcut

{{esc}} deliberately never changes your **selected color**. It is a choice rather than a mode,
and it paints nothing on its own - taking it away would only leave a brush inert for no
visible reason. Click a different swatch to change it, or leave domino coloring mode
(Done or Cancel) to clear it.

### Hidden and Unassigned Dominoes

Two special swatches exist at the top of the sidebar for hidden and unassigned dominoes:

-  **Unassigned** - These are dominoes not assigned to a color
    -  All dominoes start as "unassigned"
    -  Pressing **{{unassign}}** will remove color from any selected dominoes and return them to "unassigned"
-  **Hidden** - These are hidden dominoes (as if they were not part of the build)
    -  Hidden dominoes do not show up at all
    -  They will be removed from exported build plans
    -  NOTE:  Hidden dominoes can still be selected
        -  When selected and unhidden, they return to their original color
        -  When selected and set to a color, they are automatically unhidden

How to hide dominoes:
1.  Select some dominoes then:
2.  Press **{{hide}}** to hide them, OR
        -  Click on the "Hide" color swatch in the left hand sidebar
        -  These are the same thing: **{{hide}}** and **{{unassign}}** are the "Hide" and
           "Unassigned" swatches on the keyboard, so each also becomes your selected color,
           which is how a paint brush is turned into an eraser
        -  Each swatch shows its own key on its face, so you never have to remember which

How to un-hide dominoes:
1.  Select some hidden dominoes by either:
       -  Using the "Select" menu command in the "Hide" color swatch, OR
       -  Selecting hidden dominoes where they were originally located
2.  Choose the "Unhide" menu command from the "Hide" color swatch menu

### Expanded Domino Mode

There is a toolbar button (it looks like two arrows facing away from each other) which expands the dominoes so there are no gaps.

-  This makes it easier to select and color dominoes in domino coloring mode
-  It does not actually change the size of the dominoes in the build
-  Click it again to return to normal domino size

### Undo / Redo

Domino color changes can be undone / redone using the Undo and Redo commands ({{mod}}+Z / {{redo}}) or the toolbar buttons at the upper right.

Two notes:
- Domino selections can NOT be undone or redone.
- The current undo stack is 100 changes (this may be increased and/or made configurable in the future)
    -  Changes beyond 100 can not be undone
    -  So, setting the color of 100 single dominoes individually, say, would exceed the stack

{{#apple}}
### A few notes on the keys

-  **{{add}}**, rather than Control, is what adds to a selection. Control is left alone
   because Control and a click is how macOS itself right-clicks — and on a trackpad, Control
   and a one-finger drag is the only way to pan the build plane.
-  **{{hide}}** hides because there is no forward-delete key on a laptop: the key marked
   "delete" is {{unassign}}. On a full-size keyboard, fn+Delete hides as well.
-  **{{redo}}** redoes. Command+Y is the browser's own History window and never reaches the
   app at all.
{{/apple}}

---

[Home](home)





