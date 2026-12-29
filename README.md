# EZ Album

Turn a trip's photo folder into a print-ready photo book — the workflow used for the Iceland 2026 album, packaged as
six Claude Code skills and a local web app.

| Step | Skill / command | What it does | Output |
|---|---|---|---|
| 1 | `ez-album-split` · `node cli/ez.js split` | Sorts the photos into `DayNN_YYYY-MM-DD` folders by camera date; photos without a camera date (e.g. saved from WhatsApp) → `Undated/`. Copies by default (videos stay put); *move* also moves videos → `Video/`. | day folders |
| 2 | `ez-album-select` | Groups each day into scenes and copies the best shot of each scene (sharp, well exposed, eyes open, no strangers/screenshots). | `DayNN_*/selected/` |
| 3 | `ez-album-highlights` | The top 1–3 photos of each day as one image per day. | `Highlights/` |
| 4 | `ez-album-contents` | Trip title, intro text, numbers, route map, day titles + places (original names), contents in **3 designs**. | `Book/p001–p003` |
| 5 | `ez-album-pages` | Each day: opening page (highlight + title + description) then photo pages from `selected/`. | `Book/pNNN_DayNN_*.jpg` |
| 6 | `ez-album-cover` | **3 front + 3 back** cover suggestions. | `Covers/`, `Book/p000`, `p999` |

Three album styles (switch any time; the whole book re-renders): **Classic** (white, teal, serif — the Iceland look),
**Modern** (near full-bleed, sans-serif), **Travel Journal** (cream paper, framed photos). Album text in **Hebrew**
(right-to-left, layouts mirrored) or **English**; place names always keep their original spelling.
Page size 29.1 × 21 cm landscape at 300 dpi by default (`album.json` → `page`).

## Ask Claude (chat)

The **Ask Claude** button opens a chat beside the album. Ask for changes the way you would ask a designer: "make the first photo on this page bigger", "remove the dog photo from Day 8", "change this page's background to white", "switch to the Modern style", "rewrite the Day 3 description". Claude edits the album files, re-renders only what changed, checks the result, and the viewer refreshes.
- Claude knows which pages are open in the album viewer, so "this page" works (the chip above the message box; click × to not send it).
- Each conversation is a Claude Code session (`claude -p`, continued with `--resume`), run by the `ez-album-chat` skill. Conversations are kept in `<base>/_ezalbum/chats/` and listed under **Chats**. Every answer shows its steps and cost, and can be stopped.
- Album colours: `themeOverrides` in `album.json` (whole album), `bg` / `openerBg` in a day's file, or `bg` on a single page.

## Check, fix and share

- **Check album** (`node cli/ez.js check <base>`) compares what every step should have produced with what is on disk: days with no selected photos, missing or out-of-date highlights, day pages not laid out or not rendered, page numbers that don't match the plan, photos used on pages that no longer exist, contents rendered before titles/highlights changed, covers not chosen, and more. The app runs it after every step and shows the problems in the step list and the job log.
- Every problem has a **Fix** button. Plain re-renders run without Claude; everything else runs the step's skill for that day. Type in the box next to it (or in *Ask for a specific change*) to tell Claude exactly what you want, e.g. "use the horses photo on the opening page"; the skill then changes only that.
- **Open album viewer** shows the finished book as spreads (right-to-left for Hebrew) with a contents sidebar, page grid, keyboard/swipe navigation and a single-page mode for phones.
- **Create share folder** (`node cli/ez.js export <base> [--print] [--no-zip]`) writes `<base>/<Title>_Album/`: `index.html` (the viewer, works offline by double-click), `pages/` (2000 px), `thumbs/`, and optionally `print/` (the 300 dpi pages for a print shop), plus a `.zip` of it to send. Only rendered pages go in: no original photos, no project data, no file paths.

- **Share at home** (`node cli/ez.js share-lan <base> [--port 8080] [--minutes N]`) serves the share folder read-only to other computers on the same home network (`http://<this-pc-ip>:8080/`) until Ctrl+C. Windows may ask to allow Node.js on private networks.

Why a check is needed: Claude Code ends a run with "success" even when it could not do the work (for example a blocked command); it says so only in its message. The app therefore checks the outputs itself after each step instead of trusting the exit code.

## Requirements
- Node.js 15+ (Node 22 LTS recommended). `npm install` (sharp 0.32, exifr, heic-decode).

## iPhone photos (HEIC)
HEIC/HEIF photos are converted to high-quality JPEG (quality 92, full resolution, upright) with the camera's capture
time, time-zone offset and model copied into the JPEG's EXIF — about 1 second per photo, done automatically:
- **split** puts the JPEG in the day folder; the HEIC original stays in the trip folder (copy mode) or is kept in
  `DayNN_date/_heic/` (move mode). `split-undo` reverses both.
- **analyze / select / sheet** convert any HEIC they find in a day folder (the JPEG is written next to it; the HEIC is untouched)
  and from then on use the JPEG. A converted pair counts as one photo.
- By hand: `node cli/ez.js convert-heic <folder>` (also its DayNN_ folders).
Converted files are marked in EXIF ("EZAlbum: converted from HEIC") so they are recognised and never converted twice.
- Claude Code (`claude` on PATH, logged in) — steps 2–6 run the skills headless with `claude -p`.
- Fonts: the themes use FrankRuehl / David (Hebrew), Georgia, Segoe UI — present on Windows. On other systems install e.g. Noto Serif Hebrew / Noto Sans Hebrew (already in the font fallback lists).

## Run the app
```
cd EZAlbum
npm install
npm start            # → http://localhost:4510
```
1. Click **Browse…** and choose the trip folder (the folder with the photos), or paste its path.
2. Click **Choose plan file…** and pick the trip plan JSON exported from TravelEZ (format: `docs/TRAVELEZ_EXPORT.md`).
3. Choose language and style, **Save**. *Maximum pages* is optional: leave it empty and the book gets as many pages as
   the selected photos need (each day: an opening page + one page per ~3 photos); enter a number only if the print
   service limits the page count — the days are then shortened proportionally to fit.
4. Run steps 1–6 in order. Steps 2 and 5 can run per day or for all days (3 in parallel). Progress streams into the log panel.
5. Review in the tabs; pick a contents design (Contents) and the front/back covers (Covers). Change the style any time.

## Use the skills directly in Claude Code
Open Claude Code in this folder and type e.g. `/ez-album-select C:\Pictures\2026_Iceland --day 3`.
All skills share the rules in `docs/RULES.md` and use `node cli/ez.js` (run `node cli/ez.js help`).

## Data
Everything lives in the trip folder: `_ezalbum/album.json` (trip, days, theme), `_ezalbum/days/DayNN.json` (highlight,
description, page specs), `_ezalbum/covers.json`, `_ezalbum/work/` (contact sheets, previews, thumbnails).
Originals are never moved (unless you choose *move* in step 1), renamed or deleted.

Map data: Natural Earth 1:10m countries via `world-atlas` (public domain), in `data/`.

## Album website (TravelEZ)

`site/` is the EZ Album website, a second Firebase Hosting site in the TravelEZ project
(`travelez-album.web.app`, planned custom domain `album.travelez.app`). People sign in with their
TravelEZ account and see the albums of every trip they belong to; `/a/<tripId>/<albumId>` opens one in
the same viewer as the app and the share folder.

- Data: `trips/{tripId}/albums/{albumId}` in Firestore (titles, days, page list; see `lib/publish.js`),
  pages in Storage under `trips/{tripId}/albums/{albumId}/pages|thumbs/pNNN.jpg`.
- Access: TravelEZ's own rules (repo `my-trips-plans`, `lib/storage.rules` and `lib/firestore.rules`):
  trip members read, owner/participants write.
- Build and deploy: `npm run site:deploy` (needs `firebase login`). This deploys only the album site:
  it never touches TravelEZ's app, rules or functions.
- Local test against the emulators: serve `site/` with `firebase emulators:start --only hosting` and open
  `http://127.0.0.1:5000/?emu=1`; run the auth (9099), Firestore (8085) and Storage (9198) emulators from
  the TravelEZ repo so its rules apply.

## Builder on the website

The builder's screens are also served by the website at `/build` (`travelez-album.web.app/build`); the work still
runs on your computer. `npm start` (or, for anyone, `npx github:erezzohar/ez-album`) starts EZ Album as a local
helper on `http://localhost:4510` and opens the builder. The first time on a browser, `http://localhost:4510/pair`
hands the website the pairing token (saved in `~/.ezalbum-token`). `npm stop` stops the helper.

The helper answers only its own page and the EZ Album website (Origin check); the website must also send the
pairing token. Other websites are refused, so a page you visit can't start runs or read your folders.
For local testing of the site: `EZALBUM_DEV_ORIGIN=http://127.0.0.1:5000 EZALBUM_SITE=http://127.0.0.1:5000 npm start`.
The local page `http://localhost:4510` keeps working as before.
