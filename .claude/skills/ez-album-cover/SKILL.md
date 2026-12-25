---
name: ez-album-cover
description: EZ Album step 6 — design the photo book's front and back covers: 3 front and 3 back suggestions rendered at page size for the user to choose. Use when the user wants an album cover / back cover, or runs `/ez-album-cover <base> [notes]`.
---

# EZ Album · Covers (3 front + 3 back suggestions)

Argument: `<base>`, optionally free-text notes from the user (e.g. "back cover: waterfalls and hot water"). Read `docs/RULES.md` first. Work from the EZ Album app folder.

Candidates: the highlights (`<base>/Highlights/`) show each day's best moments; their source photos are in the days' `selected/` folders (specs in `_ezalbum/days/DayNN.json` → `highlight.photos`). Look at candidates with `compare` / Read before choosing.

Front cover suggestions (title + dates are added automatically from `album.json`):
- **A `hero`** — one large photo (2/3 of the page) + 3 smaller ones stacked. Best: a strong family photo at an iconic place, or the trip's most iconic view.
- **B `grid`** — four equal photos (2×2): two iconic landscapes + two family moments, varied colours.
- **C `full`** — one full-bleed photo with the title over it: an outstanding landscape with calm space (sky/water) where the title sits.
Back cover suggestions (no title; calm, fewer photos — the user found a 10-photo grid too busy):
- **A `row3`** — three tall photos in a row (e.g. waterfalls and hot water, or the user's theme). **B `single`** — one wide photo centred. **C `duo`** — two photos side by side.

Rules: no photo used twice on the same cover; prefer high-resolution sources for big cells (check the upscale factors printed — the hero/full cells need the largest photos; > 1.6 will print soft, say so); faces fully visible; the front cover should feel like the whole trip, not one day.

1. Write `<base>/_ezalbum/covers.json`:
   `{ "front": [ {"id":"A","layout":"hero","photos":[...4]}, {"id":"B","layout":"grid","photos":[...4]}, {"id":"C","layout":"full","photos":[...1]} ], "back": [ {"id":"A","layout":"row3","photos":[...3]}, {"id":"B","layout":"single","photos":[...1]}, {"id":"C","layout":"duo","photos":[...2]} ], "chosenFront": "A", "chosenBack": "A" }`
   (keep `chosenFront`/`chosenBack` if the user already chose). Optional per suggestion: `"title"`, `"subtitle"` overrides; back covers may have a short `"caption"`.
2. Render: `node cli/ez.js covers "<base>"` → `<base>/Covers/Front_A.jpg` … `Back_C.jpg` (chosen ones are also copied into Book as p000/p999).
3. Open each cover with Read; fix crops (focus points), swap weak photos, re-render.
4. Report: each suggestion with its photos and why, print-sharpness notes, and remind the user to choose in the app (Covers tab).
