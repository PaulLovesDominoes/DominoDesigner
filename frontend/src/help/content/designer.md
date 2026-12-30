[Home](home.md) > Build Designer

# The Build Designer

This is the page where you can edit your overall domino build:

- You can add domino elements
    -  Domino fields, [circle fields](circle-fields.md), [heck walls](heck-walls.md) and
       [fall walls](fall-walls.md)
- You can modify elements:  Move, resize, rotate, delete
- You can color elements:  By double-clicking them
    -  For more information go to [Coloring Dominoes](domino-coloring.md)

Display controls available in the Build Designer:

- Pan around the build plane:  {{pan}}
{{#apple}}    - On a trackpad this is Control and a one-finger drag, there being no right
      button of its own. With a mouse, right-drag works as well.
{{/apple}}- Rotate the view, to see your build in 3D:  {{rotate}}
- Zoom the build plane using:
    - The mouse wheel, or a two-finger scroll on a trackpad
    - The zoom in / zoom out toolbar buttons in the upper right-hand side of the screen
    - The "Reset Zoom" toolbar button - to fit the entire build plane into the available window,
      looking straight down on it again after rotating

## Add elements to your build

Use the "New" button in the toolbar to add a new element to the build plane.

-  **Field** - a rectangle of dominoes in rows
-  **Circle Field** - rings of dominoes, one inside the other (see [Circle Fields](circle-fields.md))
-  **Heck Wall** - a tilted board with dominoes lying flat against it in a checkerboard (see
   [Heck Walls](heck-walls.md))
-  **Fall Wall** - a narrow staircase with a row of dominoes on every step, which falls from the
   top down (see [Fall Walls](fall-walls.md))

## Edit elements in your build

First, click on an element currently in your build to select it.
-  Either by clicking on the element on the build plane, or clicking on the element in the sidebar.

Once the element is selected, you can:

-  Click-drag the element to move it
-  Press {{deleteElement}} to delete the element
-  Click-drag on an element's handle (the blue squares) to resize it
-  Click-drag the rotate handle, just above the element, to turn it
    -  The bar at the top of the build plane shows the angle as you turn
    -  Hold {{shift}} while turning to snap to even steps (every 15 degrees)
    -  You can also type an angle into **Rotation** in the element's properties, in degrees
       clockwise (positive angles are clockwise).

## Editing domino colors

Double-click on an element on the build plane to edit its colors, or use the three-dot menu in the sidebar and choose the "Color Dominoes" command.

Coloring always looks straight at the dominoes and turns back when you are done. A turned element (in any direction) is shown square to the screen while you color it.

## The Sidebar

### The Build Name

The top line of the sidebar is your build's name. Click it to rename the build.

Next to the build name is a three-dot menu with the following options:
- **Properties** - Edit the properties for the build and the build plane (size, color, units)
- **Import** - Import elements from some other exported build
- **Export** - Export the entire build into a file

Note that you can also import elements by dragging an exported file from your desktop into the sidebar.

### Build Elements

The sidebar shows a list of all elements in your build.

- Click an element's name to select it. 
  -  Once selected, click it again to rename it in place
- Double-click an element to open its Properties
- Hover over an element in the sidebar to see a three-dot menu
    - To be able to color the dominoes (see [Coloring Dominoes](domino-coloring.md))
    - To delete the element or edit its properties
    - To print out [build plans](build-plans.md) for the element
        - the layout and the sort plan
    - To export the element to a CSV
    - To export the element to a JSON so it can be imported into other builds

## The Build Plane

The build plane is the floor space of your build. It can hold multiple elements (fields, circle fields, heck walls, fall walls, etc.).

You can change the size of the build plane in two ways:
1.  Through the properties dialog
    -  Accessible from the three-dot menu to the right of the build name
2.  By dragging the handles on the corners or sides of the build plane
    -  Zoom out if you need to see the handles or drag the build plane larger

## Export and import

- **Export Build Design…** on the build's three-dot menu saves the whole build as a file
- **Export Element…** on an element's three-dot menu saves just that element
- **Import…** on the build's three-dot menu adds a file's elements to this build, as does
  dragging the file from your computer and dropping it on the sidebar. Either kind of file works.
  - It walks you through two steps:
     1. Match the file's colors to the colors in your inventory
     2. Import, adding any new colors to your inventory

Note:  Imported elements are placed where they were originally placed when first exported.
-  You may need to move them around on your build if they are on top of some other element.

---

[Home](home.md)


