[Home](home) > Build Designer

# The Build Designer

This is the page where you can edit your overall domino build:

- You can add domino elements
    -  Domino fields, [circle fields](circle-fields), [heck walls](heck-walls) and
       [fall walls](fall-walls)
- You can modify elements:  Move, resize, delete
- You can color elements:  By double-clicking them
    -  For more information go to [Coloring Dominoes](domino-coloring)

Display controls available in the Build Designer:

- Pan around the build plane:  {{pan}}
{{#apple}}    - On a trackpad this is Control and a one-finger drag, there being no right
      button of its own. With a mouse, right-drag works as well.
{{/apple}}- Rotate the view, to see your build in 3D:  {{rotate}}
- Zoom the build plane using:
    - The mouse wheel, or a two-finger scroll on a trackpad
    - The zoom in / zoom out toolbar buttons in the upper right hand side of the screen
    - The "Reset Zoom" toolbar button - to fit the entire build plane into the available window,
      looking straight down on it again after rotating

## Add elements to your build

Use the "New" button in the toolbar to add a new element to the build plane.

-  **Field** - a rectangle of dominoes in rows
-  **Circle Field** - rings of dominoes, one inside the other (see [Circle Fields](circle-fields))
-  **Heck Wall** - a tilted board with dominoes lying flat against it in a checkerboard (see
   [Heck Walls](heck-walls))
-  **Fall Wall** - a narrow staircase with a row of dominoes on every step, which falls from the
   top down (see [Fall Walls](fall-walls))

## Edit elements in your build

You can modify the elements currently in your build:

First, click on an element to select it. This can be done by clicking on the element as it appears on the build plane, or by clicking the element in the list of elements in the sidebar. A heck wall can also be clicked by its board, and a fall wall by its front.

Once the element is selected, you can:

-  Click-drag the element to move it
-  Press {{deleteElement}} to delete the element
-  Click-drag on an element's handle (the blue squares) to resize it
    -  A circle field stays round, keeping its middle where it is
    -  A heck wall has handles on its left and right sides only, for the board's width
    -  A fall wall has handles on its left and right sides only, which add or take away whole
       walls

## Editing domino colors

Double-click on an element on the build plane to edit its colors, or use the three-dot menu in the sidebar and choose the "Color Dominoes" command.

Coloring always looks straight at the dominoes: if you have rotated the view, it turns flat (or, for a heck wall or a fall wall, to face the wall), and turns back when you are done.

## The Sidebar

### The Build Name

The top line of the sidebar is your build's name. Click it to rename the build.

Next to the build name is a three-dot menu with the following options:
- Properties - Edit the properties for the build and the build plane (size, color, units)
- Import - Import elements from some other exported build
- Export - Export the entire build into a file

Note that you can also import elements by dragging an exported file from your desktop into the sidebar.

### Build Elements

The sidebar shows a list of all elements in your build.

- Click an element's name to select it. 
  -  Once selected, click it again to rename it in place
- Double-click an element to open its Properties
- Hover over an element in the sidebar to see a three-dot menu
    - To be able to color the dominoes (see [Coloring Dominoes](domino-coloring))
    - To delete the element or edit its properties
    - To print out [build plans](build-plans) for the element
        - the layout and the sort plan
    - To export the element to a CSV
    - To export the element to a JSON so it can be imported into other builds

## The Build Plane

The build plane is the floor space of your build. It can hold multiple elements, such as multiple domino fields.

You can change the size of the build plane in two ways:
1.  Through the properties dialog
    -  Accessible from the three-dot menu to the right of the build name
2.  By dragging the handles on the corner or sides of the build plane
    -  Zoom out if you need to see the handles or drag the build plane larger

## Export and import

- **Export Build Design…** on the build's three-dot menu saves the whole build as a file
- **Export Element…** on an element's three-dot menu saves just that element
- **Import…** on the build's three-dot menu adds a file's elements to this build, as does
  dragging the file from your computer and dropping it on the sidebar. Either kind of file works.
  It walks you through two steps:
    1. Match the file's colors to the colors in your inventory
    2. Import, adding any new colors to your inventory

Note:  Imported elements are placed where they were originally placed when first created.
-  You may need to move them around on your build if they are on top of some other element.

---

[Home](home)


