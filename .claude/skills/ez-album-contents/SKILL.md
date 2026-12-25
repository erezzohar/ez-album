---
name: ez-album-contents
description: EZ Album step 4 — write the trip introduction and contents (trip title, intro text, stats, day titles, places with original names, route map) and render 3 alternative contents designs for the user to choose. Use when the user wants the album's introduction/contents/table of contents, or runs `/ez-album-contents <base>`.
---

# EZ Album · Introduction & contents (3 alternatives)

Argument: `<base>`. Read `docs/RULES.md` first (text rules: original place names, English + local titles, no invented facts). Work from the EZ Album app folder.

Pages: p1 introduction (title, dates, intro paragraph, numbers: days / travellers / km / photos, route map) and p2–p3 contents spread. Three designs are rendered and the user picks one in the app: **A** map + day list, **B** photo tiles, **C** timeline.

1. Gather facts:
   - `node cli/ez.js status "<base>"` (days, dates, places already loaded from the TravelEZ plan, highlights).
   - `<base>/_ezalbum/work/tripplan.json` if it exists (from the TravelEZ export: per day the planned stops in order with coordinates, the night's accommodation, regions, notes such as flights; trip `summary` like "Tbilisi - Kazbegi - …"; `unscheduled` places). It is the most reliable source for names and coordinates — but stops are what was **planned**: keep in `places` only those the day's photos actually show (look at the highlights/sheets), and add unscheduled places you recognise. Days without stops (arrival/travel) use the region or the night's town.
   - The highlights in `<base>/Highlights/` and, if needed, the day contact sheets — to see what each day was about.
2. Fill `<base>/_ezalbum/album.json` (edit carefully, keep valid JSON):
   - `trip.start` / `trip.end` are optional: keep what the plan or the user set; if empty the book uses the first/last day folder dates — only fill them if those would be wrong (e.g. a first day folder that holds pre-trip photos).
   - `trip.title` (English), `trip.titleLocal` (album language), `trip.travellers`, `trip.km`, `trip.photoCount` (sum of original photos in the day folders — count them), `trip.intro` (2–3 warm sentences in the album language, only facts you know; mention km if known).
     Leave a value empty rather than guessing (e.g. travellers/km if no plan) and list what is missing in your report.
   - For every day: `title` (short English title, fits one line — e.g. "Ice & Mirror Mountains"), `titleLocal` (clear, natural title in the album language), `places` (2–5 items: original place names, plus descriptive words in the album language such as "hot spring"), `mapLabel` (short label for the map: one or two place names), `lat`/`lon` (from the plan; otherwise the main stop's real coordinates only when you are confident — say which ones you estimated).
   - `route`: list of `[lat, lon]` waypoints in travel order that follow the roads (add intermediate points so the dashed line does not cross the sea). Take them from the plan when available.
3. Render all three: `node cli/ez.js contents "<base>" --variant all` (previews in `Book/_contents_A|B|C/`, chosen variant in `Book/p001-p003`).
4. Open every rendered page with Read. Fix: overlapping map labels (shorten `mapLabel`), titles that shrink too much (shorten), wrong place spellings, places lines too long. Re-render.
5. Report: the intro text, the day titles table (English / local / places), which facts were estimated or missing, and remind the user to pick A/B/C in the app (Contents tab).
