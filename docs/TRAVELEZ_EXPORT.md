# TravelEZ → EZ Album: trip plan export format

## TravelEZ's own export (recommended — works as-is)
The JSON file TravelEZ already exports (`{ "trip": {...}, "activities": [...], "accommodations": [...], "flights": [...],
"carRentals": [...], "version": "1.0" }`) is read directly. EZ Album takes from it:

| From | Used as |
|---|---|
| `trip.name`, `trip.market.summary`, `trip.mainCountry` | trip title, route summary, country |
| `trip.startDate` / `trip.endDate` | trip dates (stored as UTC instants of local midnight; converted to the local calendar day) |
| `activities[]` with a `date` (sorted by `order`) | that day's places, in visiting order, with `location.lat/lng` for the map |
| `accommodations[]` check-in/check-out | where each night was spent (map point and route waypoint for days without activities) |
| `activities[].regions`, `accommodations[].region` | the day's region (places line for days without activities) |
| `flights[]` | a note on the travel days |
| activities without a date | kept as "unscheduled" places the skills may recognise in photos |

Booking numbers, prices, traveller names, documents and account ids are **not** copied anywhere.
Activities are the *plan*: EZ Album suggests them as each day's places; the contents step keeps the ones the photos show.

## Simple format (for other planners)

In the app the user picks the plan as a **JSON file exported from TravelEZ** ("Choose plan file…"); from the command
line: `node cli/ez.js load-plan <trip folder> <file.json>`. So TravelEZ needs an "Export for EZ Album" (download JSON)
action producing the format below.

The command line can also download it from a link (`fetch-plan`). The public trip page (`https://travelez.app/market/<id>`)
is rendered with JavaScript and blocks automated browsers, so the link must serve the JSON itself. EZ Album tries, in order:

1. the link itself (if it returns JSON),
2. `<link>/export.json`,
3. `<link>?format=json`.

So TravelEZ only needs to serve **one** of those, e.g. `GET https://travelez.app/market/mMcw5Z3rmMCV9IAzdZfH/export.json`
→ `Content-Type: application/json`. No login should be required for trips the owner has published to the market (or accept a share token in the query string).

## Format

```json
{
  "title": "Iceland Ring Road",
  "country": "Iceland",
  "start": "2026-09-15",
  "end": "2026-09-28",
  "travellers": 5,
  "totalKm": 2700,
  "days": [
    {
      "day": 1,
      "date": "2026-09-15",
      "title": "Arrival",
      "km": 50,
      "notes": "Pick up the car at the airport",
      "overnight": { "name": "Reykjavík", "lat": 64.1466, "lon": -21.9426 },
      "stops": [
        { "name": "Keflavík Airport", "lat": 63.985, "lon": -22.6056, "type": "airport" },
        { "name": "Reykjavík", "lat": 64.1466, "lon": -21.9426, "type": "city" }
      ]
    },
    {
      "day": 2,
      "date": "2026-09-16",
      "title": "Golden Circle",
      "km": 230,
      "stops": [
        { "name": "Þingvellir", "lat": 64.2559, "lon": -21.1299, "type": "nature" },
        { "name": "Öxarárfoss", "lat": 64.2650, "lon": -21.1167, "type": "waterfall" },
        { "name": "Brúarfoss", "lat": 64.2644, "lon": -20.5160, "type": "waterfall" },
        { "name": "Geysir", "lat": 64.3104, "lon": -20.3024, "type": "geothermal" },
        { "name": "Gullfoss", "lat": 64.3271, "lon": -20.1199, "type": "waterfall" }
      ]
    }
  ]
}
```

| Field | Required | Used for |
|---|---|---|
| `title`, `start`, `end` | yes | introduction page, covers |
| `travellers`, `totalKm` | no (`totalKm` = sum of day `km` if missing) | introduction numbers |
| `days[].date` | yes | matched to the photo day folders (`DayNN_YYYY-MM-DD`) |
| `days[].title` | no | default English day title |
| `days[].stops[]` `name` | yes | the day's places line — keep **original spelling** (Þingvellir, not Thingvellir) |
| `days[].stops[]` `lat`, `lon` | strongly recommended | map marker and route line |
| `days[].overnight` | no | adds a route waypoint |
| `days[].km`, `notes`, `type` | no | help the skills write titles and descriptions |

Accepted aliases (so an existing TravelEZ model can be exported as-is): `trip` wrapper object; `name` for `title`;
`startDate`/`endDate`; `travelers`; `distanceKm`; `itinerary` for `days`; `n` for `day`; `places` or `activities` for
`stops`; `lng`/`longitude`, `latitude`; `description` for `notes`. A stop may also be a plain string (name only).

The order of `stops` within each day should be the travel order — EZ Album draws the route through them.
