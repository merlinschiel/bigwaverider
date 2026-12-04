# Agent instructions: game design

Read this before changing anything a player sees. Code conventions are in
[AGENTS.md](AGENTS.md). Update this file when a design decision changes.

## The idea

Every famous big wave exists because of the seafloor in front of it. The player learns
that by playing: pick a spot, look for the swell that makes the biggest wave there, see
the crests bend over the real depths, then surf it. Each spot shows a different
mechanism, so playing all of them teaches five ways the seafloor builds a wave.

## Flow (keep it this short)

1. Home: title and the list of spots. One click on a spot opens its swell map. Hovering
   a spot shows its wave behind the menu.
2. Swell: drag the arrow on the map or use the sliders (period, direction, size), then
   "Lock in swell". The map shows the crests over the depths and the panel shows the wave
   height with and without the spot's feature, plus one or two sentences of why.
3. Surf: three waves from that swell (1.0, 1.4 and 1.8 times Hs; the last is the set
   wave). Short card after each wave, results and leaderboard after the third.

## Principles

- Light: get into the action in one or two clicks. Show instead of tell. Short labels and
  one-line hints, never paragraphs. If a text needs a second sentence, ask whether the map
  could show it instead.
- Finding the right swell is the challenge: the sliders start at their minimum, never at
  a setting that already works.
- Visuals explain themselves. In the game, prefer labels on the map or scene itself over a
  separate legend box.
- Honest physics: the "with / without" comparison and every fact on screen must come from
  the model, and the model must be a real mechanism. Simplify, never invent.
- Everyone can play: works with keyboard, mouse and touch, on phones in both orientations.
  No install: it runs from a link.

## Look

- Modern and clean: smooth vector shapes, soft gradients, crisp web fonts (Unbounded for
  display, Inter for UI), rounded glassy cards. Not retro or pixel art.
- Avoid the generic "AI" look: no gradient buttons or gradient text, no coloured glow
  shadows, no hover lifts, no small uppercase letter-spaced labels above headings. Solid
  fills, modest corner radii.
- Shared palette (style.css `:root`): dark navy background, coral (`--coral`) for the
  main action and the swell arrow, aqua for progress and highlights, gold for scores.
- Map: depth colours on a log scale, contour lines at the spot's depth ticks, steep slopes
  tinted, land as soft relief, sand at the waterline. White crests, brighter where the
  energy is focused; light blue for crests a feature sends back.

## Spot identity (subtle)

Spots share one layout and palette. They differ only in a few quiet touches: the map's
water and land tint, the surf view's sky, light and horizon silhouette, and the wave's
shape (barrel size, peel speed). A player should recognise a spot from a screenshot, but
it must still look like the same game. Never add per-spot fonts, UI colours or layouts.

| Spot | Mechanism (the lesson) | Map tint | Surf scene |
| --- | --- | --- | --- |
| Nazaré, Portugal | Canyon edge turns long swell back onto the peak | Cool Atlantic blue, canyon darkened | Dusk, headland with fort and lighthouse |
| Pipeline, Oahu | Deep water right up to a shallow reef ledge: sudden shoaling, hollow barrel | Clear tropical turquoise | Bright day, palms and beach houses |
| Mavericks, California | Reef ridge refracts and focuses swell onto one peak | Cold green-grey | Fog and pale light, Pillar Point bluff |
| Jeffreys Bay, South Africa | Swell wraps around the point and peels along the reef | Warm, sandy coast | Clear morning, low dunes and aloes |
| Teahupo'o, Tahiti | Ocean depth meets the reef in metres: thick, heavy lip | Lagoon turquoise behind a reef | Lush green peaks, warm haze |

Waves always run to the right on screen at every spot (one set of controls).

## Scoring

Points for turns, barrels, airs and time in the pocket, times a wave size bonus
(H / 4, at least 1), plus 500 for finishing the ride. Leaderboards are separate per spot
and all-time, so scores do not need to be comparable between spots.

## Writing

- Plain words, second person, present tense. No exclamation-heavy hype.
- Name places correctly with their diacritics (Nazaré, Teahupo'o).
- No emojis, no em dashes.
