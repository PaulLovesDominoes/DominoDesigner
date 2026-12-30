[Home](home.md) > Domino Inventory

# Domino Inventory

The inventory is the list of domino colors you build with. It has two tabs:
- **My Dominoes**, the colors you own, and
- **Other Dominoes**, colors you don't (see below). 

Every color you can paint with in [Coloring Dominoes](domino-coloring.md), and every color an [image mapping](image-mapping.md) is allowed to choose from, comes from these lists.

A fresh inventory starts with eleven common colors so there is something to build with right away.
Change them, delete them, or replace the whole list with your own.

## The table

Each row is one kind of domino you own.

- **Available** — how many you have
    -  Note:  You can use as many dominoes of any color as you like in your builds.
    -  "Available" will be used in the future to identify colors which are in short supply.
- **Color Name** — what you call it
- **Color** — the swatch itself; click it to open the color picker, or type the color's six-digit
  hex value beside it, with or without the "#"
- **Size** — which kind of domino it is: Pro, Centennial, Lion, K-Plank, Plank, Mini or Micro.
    - Each size has its own measurements. 
    - A color belongs to one size, so if you own red dominoes in
  two sizes, that is two rows. 
    - Once a build uses a color, its size can't be changed (hover over it
  to see which builds use it) 
    - Duplicate the row to use the color with a different size domino.
- **Material / Finish / Brand** — what the dominoes are
    - This is just for managing your inventory; these values do not affect the build
- **Shortcut** — up to 3 characters for picking this color from the keyboard. See below.
- **Notes** — anything you want to remember about them

Click any cell to edit it. Changes take effect immediately.

Click a column heading to sort by it, and click the same heading again to reverse the order.
Sorting by **Color** walks the color wheel — blacks, whites and greys first, then the colors in
rainbow order — which is usually a better way to find a color than its name.

## Active and inactive colors

Every build maintains its own set of **active** colors, chosen in the color swatches while [coloring dominoes](domino-coloring.md). Use this if you want to only build with selected colors.

You can choose which colors are active or inactive while coloring dominoes. New colors added to an inventory automatically start out as "inactive" for existing builds.

## Shortcuts

Shortcuts provide a quick way to select a color from the keyboard. They can be from one to three letters or digits.

Colors that arrive from an uploaded inventory file without a shortcut are given a unique one automatically.

Note that they should all be unique.

## Adding and deleting colors

Use **New** to add a color. It arrives at the top of the list, in grey, called "New Color", and
stays there until you rename it.

To **duplicate** colors, tick their checkboxes and press the "duplicate" button. This is a good way to get the same color but for a different size domino (for example, if you have both mini and pro dominoes of the same color).

To **delete**, tick the checkbox on each row you want gone and press the trash-can button. 
-  Deleted colors move to the **Other Dominoes** tab, where you can restore them — with their counts — or delete them for good (see below).

## Changing a color changes your build

**Editing a color** in the inventory will automatically change the color in all the builds that use that color. This is because builds refer back to the inventory for all their colors; they do not keep their own.

## Other Dominoes

The **Other Dominoes** tab holds colors you build with but don't own. A color lands there when:

- you delete it from My Dominoes;
- an uploaded inventory file leaves it out;
- an imported build brings in a color you don't have — someone else's, perhaps, or one that
  doesn't exist in the world at all.

A color in Other Dominoes:

- keeps working in your builds and will be printed in build plans
  - Its swatch is marked with a yellow **OD** for "Other Domino"
- shows what builds use that color (if any)
- **Restore** will put it back in My Dominoes with the count it had
- **Replace in Builds…** will automatically repaint all builds with a different color of your choosing
  - Note that this cannot be undone
- **delete** (with the trash can icon) will remove it for good
  - This is only available if it's not currently used in any build

Note that a color in Other Dominoes can move back to My Dominoes if it matches a color in an uploaded inventory.

## Upload and download

You can upload or download the colors in the inventory to a CSV file.

- **Download CSV** writes My Dominoes to the CSV.
    - Note that Other Dominoes are left out.
- **Upload CSV** rewrites **the whole inventory** with the uploaded colors.
    - You will be given information about the upload and an opportunity to confirm it before your inventory is touched.

### The format of the CSV file

A CSV file is a "comma-separated values" file, which is a common output from spreadsheet programs.

The CSV you upload:
-  Should have a header row naming as many of the following columns as possible:
    - id, gdcid, available, color name, color, size, material, finish, brand, shortcut, notes
    - See below for how to specify the data for each column
-  Must have, at a minimum, the "color name" (or "name") column
    -  Defaults are provided for all other columns if they don't exist
-  Blank rows are automatically skipped
-  Blank or unknown columns are automatically skipped

### Matching Dominoes

When a new inventory is uploaded, the program will do everything in its power to match uploaded colors with the domino colors used in your builds. This is to ensure your builds stay the same, as much as possible.

Specifically, an uploaded color is matched to a build color when:
1. The local "id" or the Global Domino Color ID (the GDCID) matches (see below)
2. The name matches
3. The color matches

Note:  Domino Designer will only match colors that are **the same size**. It will never match a "mini" sized domino to a "pro" domino, for example.

Other notes:
-  If there's a match, any missing data in the uploaded CSV will be copied from the existing inventory entry
-  Build colors that are not matched to any uploaded color are automatically moved to "Other Dominoes"

### The importance of identifiers

Every inventory color maintains two identifiers:
- **id** - This is the ID for the color used by the builds
- **GDCID** - The "Global Domino Color ID" which should be unique for all domino colors everywhere
    -  This keeps colors unique when people share builds via import/export

Identifier matching is the safest sort of matching when uploading new inventories using a CSV file. Therefore, we *strongly recommend* copying these identifiers into your spreadsheet.

You can see what identifiers a color has by first downloading a CSV of the inventory.

### Allowed values in the CSV for each column

Column headings can be written in any mix of capitals, and spaces, hyphens and underscores in them
are ignored, so "Color Name", "color_name" and "COLORNAME" all mean the same column.

**Blank cells** and **unusable values** are filled with defaults or newly minted identifiers, where possible.

- **id** — the color's number in your inventory, as a downloaded CSV writes it, e.g. `7`
    - Copy it from a downloaded inventory or leave it blank for a new color.
- **gdcid** (or "global domino color id") — `GDC` followed by letters and digits, e.g.
  `GDCbq7r2x9m6pzs`, in capitals or not
    - Copy it from a downloaded inventory or leave it blank for a new color.
- **available** (or "count") — a whole number, 0 or more
    - Commas and spaces are allowed, so `1,200` is fine
    - Default: 0
- **color name** (or "name") — can contain any text, up to 20 characters
    - This is the one column a row can't do without: a row with no color name is skipped
    - A longer name is shortened to fit
- **color** (or "color value", "rgb color", "rgb", "hex") — a six-digit hex color, with or without the "#",
  e.g. `#e80000` or `e80000`
    - The three-digit short form works too: `#f0c` means `#ff00cc`
    - Default: grey
- **size** (or "form factor") — Pro, Centennial, Lion, K-Plank, Plank, Mini or Micro
    - Also see "special rules" below.
    - Default: Pro
- **material** — Plastic, Wood or Other
    - Also see "special rules" below.
    - Default: Plastic, or Other for a value that isn't known
- **finish** — Standard, Clear, Translucent, Metallic, Storm or Other
    - Also see "special rules" below.
    - Default: Standard, or Other for a value that isn't known
- **brand** (or "manufacturer", "man", "mfg") — H5, Lamping, Don, Bulk, Greyhound, Lion, Dragon,
  Centennial or Other
    - Also see "special rules" below.
    - Default: Other
- **shortcut** — up to 3 letters or digits, e.g. `R` or `B2` (must be unique)
    - Anything else in the cell (spaces, punctuation) is dropped, and letters become capitals
    - Default or non-unique: one is made up from the color name
- **notes** — any text, up to 100 characters
    - Longer notes are truncated to fit

**Special rules** for size, material, finish and brand:
- Capitals, spaces and hyphens don't matter, so "K-Plank", "k plank" and "KPLANK" are all the same.
- The beginning of a value is enough, as long as it fits only one choice: "Trans" means
  Translucent and "Lamp" means Lamping.
  - A beginning that fits more than one choice isn't guessed at. "Mi" could be Mini or Micro, so it is
  listed in the upload report and treated like a blank cell.


---

[Home](home.md)
