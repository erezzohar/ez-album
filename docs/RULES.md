# EZ Album — shared rules for every skill

These come from building the Iceland 2026 album by hand. Every skill follows them.

## Safety
- Originals are never moved, renamed or deleted. The selection step **copies** into `DayNN_date/selected/`. The split step copies by default and only moves when the user asked for move mode (it keeps an undo manifest).
- Only delete files the skills created themselves (copies in `selected/`, rendered pages, previews).
- Never publish or upload photos anywhere; everything stays on this computer.

## Where things are
- Trip base folder: `<base>` (given as the skill argument). Day folders `DayNN_YYYY-MM-DD`, each with `selected/`.
- Project data: `<base>/_ezalbum/album.json` (trip + days), `<base>/_ezalbum/days/DayNN.json` (one per day: `highlight`, `description`, `pages`), `<base>/_ezalbum/covers.json`. Scratch: `<base>/_ezalbum/work/`.
- Colours: `album.json` → `themeOverrides` (`bg`, `text`, `muted`, `accent`, `rule`) changes the theme for this album; in `DayNN.json`, `bg` sets the background of all the day's pages, `openerBg` only the opening page, and a page's own `bg` only that page (hex colours, e.g. `#f4eee2`).
- Outputs: `<base>/Highlights/`, `<base>/Book/` (pNNN_*.jpg), `<base>/Covers/`.
- Tool: `node cli/ez.js <command>` from the EZ Album app folder (run `node cli/ez.js help`). Photo paths inside specs are relative to `<base>`, e.g. `Day03_2026-09-17/selected/IMG_1913.JPEG`, optionally with a focus point `@fx,fy` (0..1, the point kept centred when a cell crops the photo).
- Run every `node cli/ez.js …` command on its own, as a single plain command in Bash or PowerShell, from the EZ Album app folder. Do not chain it with `;`, `&&` or `|`, or with `cd`/`Get-ChildItem`: only a bare `node …` command is pre-approved, and anything else is blocked in the app's non-interactive runs. Use Read/Glob/Grep to look at files and folders.
- Edit JSON files with care: keep them valid JSON (UTF-8). Write only your own day's `DayNN.json` when working on one day — other days may be processed in parallel.

## A specific request from the user (fix runs)
- Any text after the skill's arguments is the user's request for this run, typed in the app's *Check album → Fix* box, e.g. "use IMG_7231 on the cover", "the Day 4 title should mention Truso", "remove the page with the dog", "add the photo of the horses".
- Do what it asks and keep everything else as it is: read the existing `DayNN.json` / `album.json` / `covers.json` first and change only what the request is about (don't redo a whole day to fix one page). Then render and look at the result as usual.
- If the request can't be done (a photo that doesn't exist, a change that breaks a rule above), say so plainly in your final message and change nothing for that part.
- Finish by running `node cli/ez.js check "<base>"` and mention any remaining error for the day or step you worked on.

## iPhone HEIC photos
- HEIC/HEIF files are converted to JPEG automatically (split / analyze / select); work with the JPEG names (`IMG_1234.jpg`, or `IMG_1234_heic.jpg` if that name was taken). The HEIC stays as the original — never delete it.
- Contact sheets and analysis list only the JPEG of a converted pair. `verify` reports any `heicWithoutJpeg`; fix with `node cli/ez.js convert-heic <folder>`.

## Looking at photos
- Never judge photos by numbers alone. Look at them: `analyze` makes labelled contact sheets (`_ezalbum/work/DayNN_sheet_N.jpg`); open each with the Read tool.
- Compare candidates side by side with `compare`; for people shots, compare the same relative crop of the faces (`--crop x,y,w,h`) to check eyes and expressions.
- Sharpness numbers (Laplacian variance) only compare photos of the same scene, never across scenes.

## Choosing the best shot of a scene (coarse grouping — the user's preference)
- A scene = same place/subject within roughly 5–15 minutes. Per location keep **one** landscape view (all angles of the same waterfall/beach/glacier are one scene); a second only if it is a clearly different place or subject.
- People: **one shot per person-or-group combination per location**. A selfie and a portrait of the same person at the same spot are duplicates. A near-identical group photo taken twice is one.
- Different people posed the same way (each child on the same viewpoint) may each be kept.
- A run of utility shots (car pickup, parking, the same meal, several wing shots from one flight) is one scene; very practical shots (receipts, signs, fuel pumps, dashboards) are usually dropped.
- Best = sharp, well exposed, good composition, everyone's eyes open, good expressions, nobody's face cut off.
- Exact duplicate files (same content hash, shown as `=NAME` on sheets) count once.
- **Skip screenshots** (phone screenshots, tickets, receipts, maps; usually PNG) and **photos whose main subject is strangers** (other tourists posing or being photographed). If unsure whether people are family, prefer photos where the family is clearly recognisable and say so in the report.

## Text in the album
- Album language comes from `album.json` → `trip.language` (`he` = Hebrew, right-to-left; `en` = English).
- **Place names always stay in their original spelling** (Þingvellir, Jökulsárlón, Kerið…) — never transliterate them into another alphabet. Descriptive words (hot spring, seals, northern lights) are in the album language.
- Day titles: `title` is a short English title (the user preferred English titles on the day opening pages — e.g. "Craters & Hot Rivers"); `titleLocal` is the same idea in the album language, clear and natural (not a literal translation that sounds odd).
- Descriptions are short (1–2 sentences), warm and factual: only what is visible in the photos or stated in the trip plan — never invent facts. Avoid putting Latin place names inside Hebrew sentences (mixed-direction text reads badly); the places line already lists them.
- Hebrew punctuation: use ׳ (U+05F3) for geresh and – (en dash) for dashes.

## Layout quality
- Faces and heads fully inside cells; horizons sensibly placed; use focus points to steer crops.
- Upscale factor (printed by every render) should stay ≤ 1.3; full-width cells may reach ~1.35. Use larger source photos for big cells.
- Reading order follows the album language (right-to-left for Hebrew: the first photo of a page is on the right) — the renderer mirrors layouts automatically; list photos in chronological order.
- Always preview what you rendered (`preview` strips or open the page with Read) and fix problems before finishing.
