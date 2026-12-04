# Big Wave Rider

A small browser surf game about how the seafloor makes the world's most famous waves.
Pick a spot, find the swell that makes the biggest wave there, then surf it. It is a plain
static web page in `web/` with no build step, published with GitHub Pages.

## Spots

| Spot | What makes the wave |
| --- | --- |
| Nazaré, Portugal | A submarine canyon turns long swell back onto the peak |
| Pipeline, Oahu | Deep water runs right up to a shallow reef ledge |
| Mavericks, California | A reef ridge bends the swell onto one peak |
| Jeffreys Bay, South Africa | Swell wraps around the point and peels along the reef |
| Teahupo'o, Tahiti | The ocean floor rises to the reef in a few hundred metres |

## How to play

1. **Pick a spot** on the world map. Each icon shows what the seafloor does there.
2. **Pick a swell** on the map: drag the swell arrow, set period and size.
3. **Lock it in** to see how the seafloor bends your swell and how big the waves get.
4. **Surf it**: you are towed into three waves from that swell.

| | Keyboard | Touch |
| --- | --- | --- |
| Steer up / down the wave | Up / Down (or W / S) | Up / down buttons |
| Pump for speed / slow down | Right / Left (or D / A) | Right / left buttons |
| Let go of the tow rope | Space (or wait) | Tap |
| Spin in the air | Left / Right | Left / right buttons |
| Pause | Esc or P | Pause button |

## Leaderboard

Scores go to a Google Sheet, with an all-time board for every spot. Add `?board` to the
game link for a live big-screen view of all spots with a QR code to join, or
`?board=pipeline` (any spot id) for one spot. Setup: [leaderboard/README.md](leaderboard/README.md).

## Run it locally

```bash
python3 tools/serve.py
```

Then open http://localhost:8000.

## How it works

- Every spot uses the same wave model: linear wave theory, one period and one direction at
  a time. Waves shoal (Ks from the dispersion relation w^2 = g k tanh(k h)) and break at
  H = 0.78 h. The spot's seafloor feature multiplies the height at the peak by a gain,
  and "without" shows the same swell with no gain. Set waves are 1.8 times Hs.
- Each spot's mechanism, with its formula, is at the top of its file in `web/js/spots/`.
  Nazaré: swell meeting the canyon's northern edge more obliquely than the critical angle
  (sin a_c = c_shelf / c_canyon) is turned back and adds to the incoming swell at the
  peak, H = (1 + R) Ks Hs.
- The map draws the crests over the depths (lines of equal travel time), brighter where
  the swell is focused. It is a simple model: no diffraction, currents or wind.

## Data and sources

- Nazaré depths: EMODnet Bathymetry Consortium, EMODnet Digital Terrain Model (CC BY 4.0).
- Other spots: see the credit on each map and `tools/build_bathymetry.py`, which builds
  every grid.
- World map: Natural Earth 1:50m land polygons (public domain), simplified by
  `tools/build_world.py`.

Literature:

- Hope, G. et al. (2026). *Focusing of Swell at the Nazaré Submarine Canyon.* EGUsphere
  preprint. https://doi.org/10.5194/egusphere-2026-2778
- Magne, R. et al. (2007). *Evolution of surface gravity waves over a submarine canyon.*
  Journal of Geophysical Research, 112, C01002. https://doi.org/10.1029/2005JC003035
- Bosboom, J. and Stive, M. J. F. (2023). *Coastal Dynamics.* TU Delft Open Textbook.
  https://doi.org/10.5074/T.2021.001

## Working on it

Code and design guides for contributors and coding agents: [AGENTS.md](AGENTS.md) and
[GAME_DESIGN.md](GAME_DESIGN.md).
