---
name: ez-album-highlights
description: EZ Album step 3 — choose the top 1-3 photos of each trip day and render one highlight image per day into <base>/Highlights (single photo or collage). Use when the user wants trip highlights / best views per day, or runs `/ez-album-highlights <base> [--day N]`.
---

# EZ Album · Highlights (1–3 photos per day)

Arguments: `<base>`, optionally `--day N`. Source: only each day's `selected/` folder. Read `docs/RULES.md` first. Work from the EZ Album app folder.

The highlight image (2400×1600, 3:2) opens each day in the book (next to the day title) and appears on the contents pages, so it should be the day at a glance: the most striking views (iconic landscapes, dramatic light — sunsets, aurora, rainbows) plus, ideally, one good family moment. Prefer variety (landscape + people + another place) over three similar views. A single photo is fine when one shot clearly stands out.

For each day:
1. `node cli/ez.js analyze "<base>" <N> --selected` and open the contact sheets with Read (columns show W×H and orientation).
2. Choose 1–3 photos and a layout that fits their orientation:
   - `single` · `2h` (two side by side, tall cells — good for 2 portraits) · `2v` (two stacked, wide strips — crops 4:3 a lot)
   - `pl` / `lp` (a 9:16 portrait + a wide cell; portrait first / last) · `3` (big cell + two small stacked) · `3h` (three tall cells) · `3p` (portrait + two wide stacked)
   Photos are listed in reading order (the renderer handles right-to-left). Add focus points (`@fx,fy`) so faces/subjects stay in frame.
3. Write `<base>/_ezalbum/days/DayNN.json` → set `"highlight": { "layout": "...", "photos": ["DayNN_date/selected/IMG_x.JPEG@0.5,0.4", ...] }` (keep the file's other fields).
4. Render: `node cli/ez.js highlight "<base>" <N>` → `<base>/Highlights/DayNN_<Title>.jpg` (upscale factors printed; keep ≤ ~1.3).
5. Open the result with Read. Fix crops (focus points) or layout until heads/faces are fully in frame and nothing important is cut. Re-render.

Report per day: file, layout, photos (one-line description each), and why.
