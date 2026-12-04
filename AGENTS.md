# Agent instructions: code

Big Wave Rider is a small browser surf game. You pick a famous surf spot, pick a swell on a
map of the real seafloor, see how the seafloor shapes the wave, then surf three waves from
that swell. Read [GAME_DESIGN.md](GAME_DESIGN.md) before changing anything players see.
Keep both files up to date when you change how the code or the game works.

## Hard rules

- Plain static site in `web/`: ES modules, no build step, no npm dependencies, no
  frameworks. It must run from GitHub Pages and from `python3 tools/serve.py`.
- No emojis anywhere (UI, code, comments, data, commits). Avoid em dashes in text.
- Comments sparse: only what is not obvious. No section banner lines, no long narrative
  headers, no paper citations in code (sources go in the README).
- Never mention an event, class or presentation the game was made for.
- External scripts only from cdnjs (the QR code on the big-screen board). Fonts from
  Google Fonts.
- Do not commit unless asked.

## Layout

| Path | What it is |
| --- | --- |
| `web/index.html` | All screens and overlays; import map with `?v=dev` cache stamps |
| `web/style.css` | All styles; colour tokens on `:root` |
| `web/js/main.js` | Screens, swell panel, session flow, leaderboard UI, input |
| `web/js/world.js` | `WorldMap`: the home screen spot picker (land outline and spot pins) |
| `web/js/physics.js` | Shared wave physics, depth grid loading and sampling, `Forecast` |
| `web/js/map.js` | `SwellMap`: depth rendering, swell ring, crests, drawing helpers for landmarks |
| `web/js/crests.js` | Crest lines: eikonal travel time over the depths, marching squares |
| `web/js/surf.js` | `SurfGame`: the surfing view and its rules, `DEFAULT_SCENE` |
| `web/js/spots/<id>.js` | One file per surf spot: physics, texts, map and scene |
| `web/js/spots/index.js` | `SPOTS` list (home screen order) |
| `web/js/leaderboard.js` | Client for the Google Sheet leaderboard |
| `web/data/<id>/bathymetry.{bin,json}` | Depth grid per spot |
| `web/data/world.json` | Simplified world land outline for the home map |
| `tools/build_bathymetry.py` | Builds the depth grids (real data or modelled) |
| `tools/build_world.py` | Builds `world.json` from Natural Earth |
| `tools/serve.py` | Local no-cache server |
| `leaderboard/Code.gs` | Apps Script backend (all-time board per spot) |

## The spot plug-in

Everything specific to a surf spot lives in `web/js/spots/<id>.js`; the core files must
not contain spot names or coordinates. `spots/nazare.js` is the reference implementation.
A spot module default-exports:

- `id` (matches `web/data/<id>/` and the leaderboard spot id; lowercase, `[a-z0-9-]`),
  `name`, `region` (one short line), `tagline` (2 or 3 words, shown on the picker until
  the player has a best score), `feature` (noun for the bars: "With the {feature}").
- `peak: [x, y]` in the local frame (metres, x east, y north).
- `pin: { lat, lon, label }`: where the spot sits on the home world map and which side of
  its icon the label goes: "right", "left", "above", "below" or "above-left", or
  `(compact) => side` for a different side on small maps (narrower than 560 px). Pick sides
  so labels do not cover nearby pins; the map zooms as far as all pins and labels allow.
- `icon`: SVG markup for a 32 x 32 viewBox, drawn in a round badge on the world map. It
  shows the spot's mechanism in a few strokes, using the classes `wave` (white crest line;
  add `thin`, `thick` or `ray`), `floor` (sand seafloor in cross-section), `shallow` (teal
  shallow water in plan view), `land` and `peak` (white dot).
- `swell: { period: [min, max, step], dir: [min, max, step], size: [min, max, step] }`.
  Directions are compass degrees the swell comes FROM; a range may pass north by going
  above 360 (for example `[300, 380, 5]`). Sliders start at the minimum.
- `demo: { period, dir, size }`: a good swell for the home screen background.
- `forecast(period, dir, size)`: returns `new Forecast({ period, direction, h0, gain, ... })`
  (physics.js). `period`, `direction` and `h0` (the size) are required by the core;
  `gain` is the height factor at the peak from the seafloor feature; optionally `plainGain`,
  `plungeFrom` (period from which waves barrel), `lip` (barrel size, 1 = default) and
  `peel` (peel speed, 1 = default), plus whatever the texts need.
- `explain(fc)`: one or two sentences for the reveal panel: why this swell does what it
  does here. `finalFact(fc)`: one sentence after the session, with a hint if the swell
  was poor.
- `barTop` (optional): metres for a full comparison bar (default 25).
- `map`: `center`, `span` (metres always visible), `ring: { center, radius }` for the
  direction ring, and optionally `depthTicks`, `steep` (bottom slope range shaded as
  steep), `fade` ([near, far] metres from the coast, or `(x, y) => 0..1`) for where the
  incoming swell lines show, `depthAt` and `tint(x, y, h)` overrides, `theme` (colours,
  see `DEFAULT_THEME` in map.js), `credit`, `creditShort`, `peakSide` ("left" / "right" or
  `(small) => side`), and
  `landmarks(m)`, which draws labels with the `SwellMap` helpers `m.label`, `m.beach`,
  `m.lighthouse`, `m.sidePill`, `m.pill`, `m.toScreen`. It may also read `m.ctx`,
  `m.small` (map narrower than 560 px), `m.scale` (px per metre), `m.size` and
  `m.forecast` (null before lock-in).
- `crests` (optional): `energy(x, y, fc)` for crest brightness (1 = normal) and
  `turned(fc, T)` for a second, light-blue set of crests (Nazaré's reflected swell),
  returning `{ time(x, y) -> arrival time or NaN, peak: [x, y] or null, strength: 0..1 }`.
- `scene` (optional): surf-view look, overriding `DEFAULT_SCENE` in surf.js: `sky` stops,
  `sun`, `clouds` (opacity), `cloudTint` ([r, g, b]), `haze`, `face` stops, `flats`, and `backdrop(ctx, game, x, y)`
  that draws the coast on the horizon (x is the anchor, y the horizon line).

The active depth grid is global in physics.js. `loadBathymetry(id)` loads a spot's grid
(once, cached) but does not activate it, because loads started by hovering can finish in
any order. main.js calls `useBathymetry(id)` synchronously right before anything that
samples the grid: the home preview's forecast, `enterSwell`, `lockIn` and every map frame.
Spot hooks can therefore assume their own grid is active; do not call `loadBathymetry`
from spot code.

### Adding a spot

1. Build `web/data/<id>/` with `tools/build_bathymetry.py` (add an entry to its spot
   config). Grid at most about 150k cells. Put (0, 0) at the peak.
2. Copy the shape of `spots/nazare.js` into `spots/<id>.js`.
3. Add it to `spots/index.js` and add `"./js/spots/<id>.js": "./js/spots/<id>.js?v=dev"`
   to the import map in `index.html` (otherwise browsers may cache an old copy after a
   deploy).
4. Give it a `pin` and an `icon`, and check the home world map at desktop and phone widths
   (labels must not overlap other pins).
5. Check it in a browser: home hover, map before and after lock-in, all three waves, the
   final screen. No console errors.

## Physics conventions

Linear wave theory, one period and one direction at a time. Shared pieces in physics.js:
dispersion (`wavenumber`, `speeds`), shoaling (`Ks = sqrt(cg0 / cg)`), breaking at
`H = 0.78 h`, set wave = 1.8 Hs. A spot's seafloor effect enters as one number, `gain`, so
the reveal can compare "with" and "without" the feature honestly. Keep each spot's model
simple enough to explain in two sentences, grounded in a known mechanism (refraction,
reflection, focusing, shoaling over a steep reef), and write the formula in the top
comment of the spot file. Sources go in the README.

## Leaderboard

All-time board per spot in a Google Sheet (`leaderboard/README.md`). Rows: Time, Name,
Score, Period, Direction, Size, Spot; an empty Spot means `nazare`. The client
(`leaderboard.js`) has `fetchBoard({ spot })`, `fetchAllBoards()` and
`submitScore(spot, ...)`. Changing `Code.gs` needs a redeploy by the owner
(Manage deployments, New version), which you cannot do: tell them.

## Local storage keys

`bwr-best-<spot>`, `bwr-spot`, `bwr-name`, `bwr-tutorial`. Old `nazare-*` keys are migrated
once in main.js.

## Testing

Run `python3 tools/serve.py` and open http://localhost:8000. If no browser tool is
available, Playwright with a local headless Chromium works for screenshots. Check every
spot you touched on desktop and phone widths (portrait 390 x 844 and landscape).
`?board` and `?board=<id>` show the big-screen leaderboard.
