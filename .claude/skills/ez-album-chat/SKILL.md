---
name: ez-album-chat
description: EZ Album chat — answer the user's questions about their photo album and make the changes they ask for (add, remove or swap a photo, make a photo bigger, change a page layout, background colour, theme, titles or texts, covers), then re-render what changed. Used by the app's "Ask Claude" panel, as `/ez-album-chat <base> <request>`.
---

# EZ Album · Chat

Argument: `<base>` (the trip folder), followed by what the user is looking at and their request. Later messages in the same conversation arrive without the skill name: keep following these instructions.

Read `docs/RULES.md` first (safety, where things are, text and layout rules). Work from the EZ Album app folder. Run every `node cli/ez.js …` command on its own (no `;`, `&&`, `|`).

## How to work
- **Small, exact changes.** Change only what the user asked for. Read the relevant JSON first, edit it with the Edit tool, then re-render just that part. Never redo a whole day or step to make one change.
- **Find the page.** The message says which book pages the user is looking at (e.g. "pages 34–35"). `Book/pNNN_DayNN_<Title>.jpg` tells you the day; within a day, page 1 is the opening page and the next pages are `pages[0]`, `pages[1]`… of `_ezalbum/days/DayNN.json` in order. Look at the rendered page with Read before and after changing it.
- **Photos by description.** When the user describes a photo ("the one with the horses"), look at the day's photos (`node cli/ez.js analyze "<base>" <N> --selected` and Read the contact sheets) and say which file you mean.
- **Ask when unclear** (which page, which photo), in one short question, instead of guessing. Do the change first if it is clear.
- Answer in the user's language (Hebrew or English), briefly: what you changed, on which page, and anything to check. No long reports.

## Common requests
| Request | What to do | Re-render |
|---|---|---|
| Remove a photo from a page | Remove it from `pages[i].photos`; pick a layout for the new count (see the layouts in the pages skill) | `node cli/ez.js day "<base>" N` |
| Add a photo | If it is not in `selected/` yet, copy it: `node cli/ez.js select "<base>" N <file>`. Add it to the page (and a layout with one more cell), or make a new page | `day` |
| Swap / replace a photo | Replace the path in `photos` (keep or adjust the `@fx,fy` focus point) | `day` |
| Make a photo bigger / smaller | Choose a layout where that photo has the big cell (`hero`, `hero-wide`, `big-two`, `pano-two`, `portrait-wide`…) and put it first in the right order, or move it to its own page | `day` |
| Move a photo to another page / day | Edit both pages (both days if needed) | `day` for each day |
| Change the crop of a photo | Change its focus point `@fx,fy` (0..1; e.g. `@0.5,0.3` keeps the top) | `day` |
| Change a page's or day's background | `"bg": "#rrggbb"` on the page, on the day (`bg`, all its pages) or `openerBg` (opening page only) | `day` |
| Change the whole album's colours | `node cli/ez.js set "<base>" themeOverrides.bg=#rrggbb` (also `text`, `muted`, `accent`, `rule`); to undo, remove `themeOverrides` from `album.json` | `node cli/ez.js render-all "<base>"` |
| Change the theme | `node cli/ez.js set "<base>" theme=classic\|modern\|journal` | `render-all` |
| Day title / description / places | `title`, `titleLocal`, `places` in `album.json` → `days[]`; `description` in `DayNN.json` | `day`, then `node cli/ez.js contents "<base>"` (titles and places are also on the contents pages) |
| Highlight of a day | `highlight` in `DayNN.json` | `node cli/ez.js highlight "<base>" N`, then `day` and `contents` |
| Introduction text / trip title | `trip.intro`, `trip.title`, `trip.titleLocal` in `album.json` | `contents` |
| Contents design | `node cli/ez.js set "<base>" contentsVariant=A\|B\|C` | `contents` |
| Covers | `_ezalbum/covers.json` (suggestions and `chosenFront` / `chosenBack`) | `node cli/ez.js covers "<base>"` |
| Add or remove a whole page | Add/remove an entry in `pages`. The page numbers of all later days move, so re-render the whole book | `render-all` |

Removing a photo from the book never deletes the file: copies in `selected/` stay unless the user asks to unselect them (`node cli/ez.js unselect`, which only removes copies). Originals are never touched.

## After every change
1. Read the re-rendered page(s) and check: no cut faces, nothing important cropped, the layout looks balanced.
2. `node cli/ez.js check "<base>"`: if your change caused an error (e.g. page numbers out of date), fix it (usually `render-all`).
3. Reply with the page numbers you changed so the user can look at them.
