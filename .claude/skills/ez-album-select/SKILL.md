---
name: ez-album-select
description: EZ Album step 2 — for each day folder, group photos into scenes and copy the single best photo of each scene into DayNN_date/selected (copy only). Use when the user wants the best pictures picked per day, or runs `/ez-album-select <base> [--day N]`.
---

# EZ Album · Select the best photo of every scene

Arguments: `<base>` (trip folder) and optionally `--day N` (only that day). Without `--day`, do every day folder in order
(for many days you may use the Agent tool to run one day per subagent, giving each this skill's instructions and docs/RULES.md).

Read `docs/RULES.md` first — especially *Choosing the best shot* (coarse scene grouping, one shot per person/group, no strangers, no screenshots). Work from the EZ Album app folder.

For each day:
1. `node cli/ez.js analyze "<base>" <N>` — prints capture time, size, orientation, sharpness, exposure and exact duplicates, and writes contact sheets `<base>/_ezalbum/work/DayNN_sheet_*.jpg`. **Open every sheet with Read** and look at every photo.
2. Group into scenes (time gaps + what you see). Be coarse: one landscape per location, one shot per person/group per location, utility runs = one scene.
3. Within each multi-photo scene compare candidates: `node cli/ez.js compare "<base>/_ezalbum/work/cmp_DayNN_x.jpg" <files...>`; for people, also compare face crops (`--crop 0.3,0.2,0.4,0.35`) to check eyes and expressions. Prefer sharp, well-exposed, well-composed, eyes open.
4. Copy the picks: `node cli/ez.js select "<base>" <N> IMG_1.JPEG IMG_7.JPEG ...` (copy only; it refuses to overwrite). If you change your mind, `unselect` removes only copies.
5. If `selected/` already had photos before you started (the user may have curated it), do not remove them unless they clearly break the rules — mention them instead.
6. Verify: `node cli/ez.js verify "<base>"` — original count unchanged, no orphan copies.
7. Write a short note to `<base>/_ezalbum/work/DayNN.selection.md`: scenes → pick (from candidates), skipped screenshots/strangers/duplicates, doubts.

Final report: per day `originals → selected`, notable decisions, and anything the user should check (people you were unsure about, blurry-only scenes).
