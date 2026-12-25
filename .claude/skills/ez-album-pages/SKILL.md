---
name: ez-album-pages
description: EZ Album step 5 — lay out the photo book pages for each trip day: an opening page (day highlight + title + short description) followed by photo pages built from the day's selected photos, rendered at print size. Use when the user wants album/photo-book pages for the trip days, or runs `/ez-album-pages <base> [--day N]`.
---

# EZ Album · Day pages

Arguments: `<base>`, optionally `--day N`. Without `--day`, do every day (one subagent per day is fine; each must only write its own `DayNN.json`).
Read `docs/RULES.md` first. Work from the EZ Album app folder. Source photos: only the day's `selected/` folder.

Each day = **opening page** (rendered automatically from the day's highlight image, title, places line and your description) + **photo pages**.

1. Pages for the day: `node cli/ez.js plan "<base>"` → `pages` for day N (opening page included). So write about `pages - 1` photo pages. Without a maximum the plan is simply "one page per ~3 selected photos"; with a maximum (`album.json` → `totalPages`) it is the day's share — then stay at or under it. Fewer pages is fine when the day's photos don't fill them (say so); the plan follows the pages you write.
2. Look at every selected photo: `node cli/ez.js analyze "<base>" <N> --selected` and Read the sheets (W×H/orientation, time).
3. Description (`description` in `DayNN.json`): 1–2 sentences in the album language, warm and factual, describing the day as seen in the photos (style example, Hebrew: "יום של אדמה חמה: מכתש עם אגם טורקיז, טיול בעמק מלא אדים ומפלים, ורחצה בנהר חם. ובערב, כמו תמיד, ארוחה משפחתית בבקתה."). No Latin place names inside Hebrew sentences.
4. Photo pages, chronological, grouped by place/stop (one stop or theme per page), 2–4 photos per page (a single hero only for a truly outstanding photo), varied layouts, mix of landscapes / people / fun moments. Layouts (photos listed in reading order; cells crop, so add focus points):
   - `hero` (one photo, fills the page) · `hero-wide` (one wide photo kept 16:9) · `two` · `two-stack` · `portrait-wide` (9:16 portrait + 16:9 wide)
   - `three-tall` (3 portraits) · `portrait-two` (portrait + 2 wide stacked) · `two-portrait` (2 wide stacked + portrait) · `big-two` (big + 2 small) · `pano-two` (panorama + 2 below) · `two-pano` (2 + panorama below)
   - `grid4` (2×2, cells ~3:2) · `portrait-three` (portrait + 1 wide + 2 small) · `four-tall` · `pano-three` (panorama + 3 below) · `grid6`
   Match photo orientation to the cell shape (portraits in tall cells). Each page: `{ "title": "Kerid", "layout": "grid4", "photos": ["DayNN_date/selected/IMG_1.JPEG@0.5,0.4", ...] }` (`title` = short ASCII word, used only in the file name).
5. Write `<base>/_ezalbum/days/DayNN.json` → `description` and `pages` (keep `highlight`).
6. Render: `node cli/ez.js day "<base>" <N>` → `Book/pNNN_DayNN_*.jpg` (page numbers come from the plan; upscale factors printed).
7. Preview: `node cli/ez.js preview "<base>/_ezalbum/work/pages_DayNN.jpg" <page files...> --rtl` (use `--rtl` for Hebrew albums) and Read it. Fix cut-off heads/faces, awkward crops, strangers, photos too small for their cell (upscale > 1.3). Repeat until every page looks good.

Report: table page → layout → photos (short description each), the description text, photos left out and why, anything to check.
