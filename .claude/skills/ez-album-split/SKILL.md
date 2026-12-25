---
name: ez-album-split
description: EZ Album step 1 — sort a trip's photo folder into day folders (DayNN_YYYY-MM-DD) by capture date, videos into Video/. Use when the user wants a trip's pictures split into days, or runs `/ez-album-split <base> [move]`.
---

# EZ Album · Split a trip folder into day folders

Argument: `<base>` = the trip folder (photos directly inside it). Optional word `move` = move instead of copy (only when the user asked).

Read `docs/RULES.md` first (safety rules). Work from the EZ Album app folder.

1. Dry run: `node cli/ez.js split "<base>" --dry-run`. It lists the day folders it would create. Photos without a camera (EXIF) date — usually images saved from messaging apps — go to `Undated/`, not to a day (their file date is only when they were saved). Videos are left in place in copy mode (moved to `Video/` in move mode).
2. Sanity checks before writing anything:
   - Dates far outside the rest of the trip (e.g. a folder of recap images months later, or an old photo) — still split, but flag them in the report.
   - If `<base>/_ezalbum/album.json` has `trip.start`/`trip.end` (from the TravelEZ plan), compare: days outside that range are suspicious (camera clock / time zone). Report; do not "fix" dates on your own.
   - If day folders already exist, the tool reuses folders with the same date and continues numbering after the highest existing day.
3. Run it: `node cli/ez.js split "<base>" --mode copy` (or `--mode move` only if requested). Copy is the default; originals stay.
   iPhone HEIC/HEIF photos are converted to JPEG on the way (≈1 s each, capture time kept): the day folder gets the JPEG; the HEIC original stays in `<base>` (copy) or in `DayNN_date/_heic/` (move). The output reports `heicConvertedToJpeg`.
4. Verify: `node cli/ez.js verify "<base>"` and `node cli/ez.js status "<base>"`. Counts per day must add up to the number of photos split.
5. Report: a short table (day folder → photo count), how many HEIC photos were converted, how many photos went to `Undated/` (look at a contact sheet of them — `node cli/ez.js sheet "<base>/_ezalbum/work/undated" "<base>/Undated"` — and say what they seem to be, e.g. maps, screenshots, shared photos; the user can move any into a day folder), videos, anything suspicious. Mention `node cli/ez.js split-undo "<base>"` reverses the split.
