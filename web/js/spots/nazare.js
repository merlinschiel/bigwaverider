// Nazare: the canyon edge turns long swell back onto the peak off Praia do Norte.
//   sin(a_c) = c_shelf / c_canyon     critical angle at the canyon edge
//   H = (1 + R) Ks Hs                 R: share turned back by the edge

import { Forecast, bathymetry, depth, ramp, sampleGrid, speeds, unit, wrapDeg } from "../physics.js";
import { smooth } from "../map.js";

const EDGE_BEARING = 76;               // northern canyon edge near the head
const SHELF_DEPTH = 20;                // shelf next to the edge (m)
const CANYON_DEPTH = 150;              // canyon floor just below the edge (m)
const MIRROR_DEPTH = 60;               // contour used as the mirror line
const PEAK = [-1200, -850];
const LIGHTHOUSE = [-390, -950];

// 0 = swell runs straight into the canyon, 90 = along the edge
function incidence(direction) {
  return Math.abs(wrapDeg(direction - 180 - (EDGE_BEARING + 90)));
}

function criticalAngle(period) {
  const ratio = speeds(period, SHELF_DEPTH)[0] / speeds(period, CANYON_DEPTH)[0];
  return Math.asin(Math.min(ratio, 1)) * 180 / Math.PI;
}

// Share of the swell the edge turns back (0 to 1)
function reflection(period, direction) {
  const a = incidence(direction), ac = criticalAngle(period);
  return ramp(ac - 10, ac + 5, a) * (1 - ramp(60, 80, a));
}

// x of the mainland shoreline (first land seen from the west) at latitude y
function shorelineX(y) {
  const { y0, dx, ny, shoreline } = bathymetry();
  const f = Math.min(Math.max((y - y0) / dx, 0), ny - 1.001);
  const j = Math.floor(f), t = f - j;
  return shoreline[j] * (1 - t) + shoreline[j + 1] * t;
}

const shelfDepth = (dist) => 13 * (Math.max(dist, 0) / 1000) ** 0.75;
const canyonExcess = (x, y, h) => h - shelfDepth(shorelineX(y) - x);

// Parabola with its axis along the swell, fitted to the MIRROR_DEPTH contour north of the canyon
function mirror(direction) {
  const D = unit(direction - 180), E = [-D[1], D[0]];
  const edge = [];
  for (let x = -5000; x <= -800; x += 80) {
    for (let y = -600; y > -2600; y -= 40) {
      if (depth(x, y) >= MIRROR_DEPTH) { edge.push([x, y]); break; }
    }
  }
  const fit = (fx, fy) => {
    let s1 = 0, s2 = 0;
    for (const [x, y] of edge) {
      const mx = x - fx, my = y - fy, v = Math.hypot(mx, my) + mx * D[0] + my * D[1];
      s1 += v; s2 += v * v;
    }
    const mean = s1 / edge.length;
    return [mean, Math.sqrt(Math.max(s2 / edge.length - mean * mean, 0))];
  };
  let best = null;
  for (let fx = -1800; fx <= -350; fx += 50) {
    for (let fy = -1000; fy <= 1200; fy += 50) {
      const h = depth(fx, fy);
      if (!(h > 4 && h < 15)) continue;
      const [C, err] = fit(fx, fy);
      if (!best || err < best.err) best = { F: [fx, fy], C, err };
    }
  }
  if (!best) return null;
  const psi = edge.map(([x, y]) => {
    const mx = x - best.F[0], my = y - best.F[1];
    return Math.atan2(mx * E[0] + my * E[1], mx * D[0] + my * D[1]);
  });
  return { ...best, D, E, edge, psiLo: Math.min(...psi), psiHi: Math.max(...psi) };
}

// Crests sent back by the edge, converging on the mirror's focus
function turnedCrests(fc, T) {
  const m = mirror(fc.direction);
  if (!m) return null;
  const cShelf = speeds(fc.period, SHELF_DEPTH)[0];
  let s = 0;
  for (const [x, y] of m.edge) s += sampleGrid(T, x, y) + Math.hypot(x - m.F[0], y - m.F[1]) / cShelf;
  const tFocus = s / m.edge.length;
  return {
    strength: fc.reflected,
    peak: fc.reflected >= 0.3 ? m.F : null,
    time(x, y) {
      const rx = x - m.F[0], ry = y - m.F[1], r = Math.hypot(rx, ry);
      const psi = Math.atan2(rx * m.E[0] + ry * m.E[1], rx * m.D[0] + ry * m.D[1]);
      if (psi >= m.psiLo && psi <= m.psiHi && r < m.C / (1 + Math.cos(psi)) && r > 40) return tFocus - r / cShelf;
      return NaN;
    },
  };
}

// Rough energy pattern: focus north of the canyon, shadow south of it
function energy(x, y, fc) {
  const focus = fc.focus ??= Math.min(Math.max((fc.featureGain - 1) / 0.8, 0.35), 1);
  const blob = (cx, cy, sx, sy) => Math.exp(-0.5 * (((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2));
  return 1 + 1.3 * focus * blob(-1300, 0, 1200, 1400) - 0.9 * blob(-1200, -3200, 1600, 1200);
}

function landmarks(m) {
  const sm = m.small;
  const at = [-3300, -2080], rot = 0.06;
  m.label("NAZARÉ CANYON", at[0], at[1], { rotate: rot, align: "center", spacing: sm ? "3px" : "5px",
    font: `800 ${sm ? 12 : 15}px Inter, sans-serif`, color: "rgba(200,244,255,0.95)", shadow: true });
  m.label("underwater valley, up to 5 km deep", at[0], at[1] - (sm ? 420 : 330), { rotate: rot, align: "center",
    font: `500 ${sm ? 10 : 12}px Inter, sans-serif`, color: "rgba(200,244,255,0.8)", shadow: true });
  m.label("NAZARÉ", 1500, -1900, { spacing: "3px", font: "700 12px Inter, sans-serif", color: "rgba(230,240,248,0.7)" });
  m.beach("Praia do Norte", [shorelineX(1000), 1000], "left");
  m.beach("Praia da Nazaré", [shorelineX(-2050), -2050], "right");
  m.lighthouse(LIGHTHOUSE, "Nazaré Lighthouse");
}

// Fort and lighthouse on the Nazare headland
function backdrop(ctx, g, bx, by) {
  const grad = ctx.createLinearGradient(0, by - 90, 0, by);
  grad.addColorStop(0, "rgba(70,84,116,0.95)");
  grad.addColorStop(1, "rgba(150,140,150,0.9)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(bx - 700, by);
  ctx.lineTo(bx - 700, by - 84);
  ctx.bezierCurveTo(bx - 420, by - 92, bx - 200, by - 86, bx - 90, by - 64);
  ctx.bezierCurveTo(bx - 40, by - 52, bx + 10, by - 30, bx + 50, by);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#e9e0cf";
  ctx.fillRect(bx - 128, by - 82, 34, 12);
  ctx.fillStyle = "#e0484a";
  ctx.fillRect(bx - 110, by - 98, 8, 16);
  ctx.fillStyle = "#fff1c8";
  ctx.fillRect(bx - 109, by - 102, 6, 4);
}

export default {
  id: "nazare",
  name: "Nazaré",
  region: "Praia do Norte, Portugal",
  tagline: "Canyon focus",
  feature: "canyon",
  peak: PEAK,
  pin: { lat: 39.61, lon: -9.10, label: (compact) => (compact ? "above" : "right") },
  icon: '<path class="floor" d="M0 23H7L11 34L15 23Q24 21 32 17V34H0Z"/>'
    + '<path class="wave" d="M1 17C8 17 12 15 15 5C17 11 20 15 31 15"/>',
  swell: { period: [6, 22, 1], dir: [240, 340, 5], size: [1, 9, 0.5] },
  demo: { period: 18, dir: 300, size: 7 },

  forecast(period, direction, h0) {
    const reflected = reflection(period, direction);
    return new Forecast({ period, direction, h0, gain: 1 + reflected, reflected, incidence: incidence(direction) });
  },

  explain(fc) {
    let msg;
    if (fc.reflected >= 0.5) msg = "The canyon edge turns the swell back onto the peak, and the heights add up.";
    else if (fc.incidence > 60) msg = "From this direction the swell runs along the canyon edge and hardly hits it.";
    else if (fc.period < 12) msg = "Short swell slips across the canyon edge, so little is turned back.";
    else msg = "From this direction the swell hits the canyon edge too head-on and crosses it.";
    if (fc.setWave().breaker === "plunging") msg += " Long swell breaks steep and hollow: look for the barrel.";
    return msg;
  },

  finalFact(fc) {
    const gain = fc.featureGain;
    return gain >= 1.15
      ? `The canyon made your waves ${gain.toFixed(1)}x bigger than a normal beach would.`
      : "This swell barely felt the canyon. Try a long swell from the west-northwest.";
  },

  map: {
    center: [-2000, 300],
    span: [9000, 8600],
    ring: { center: LIGHTHOUSE, radius: 4200 },
    depthTicks: [5, 20, 50, 100, 200, 500],
    steep: [0.07, 0.3],
    fade: (x, y) => smooth(1300, 2900, shorelineX(y) - x),
    depthAt: (x, y) => (x > shorelineX(y) + 250 ? Math.min(depth(x, y), -1) : depth(x, y)),
    tint: (x, y, h) => (h > 30 && canyonExcess(x, y, h) > 30 ? [[10, 30, 90], 0.25] : null),
    theme: {
      water: [[0, [138, 226, 218]], [0.3, [44, 166, 186]], [0.62, [18, 86, 132]], [1, [7, 24, 52]]],
      land: [[30, 36, 46], [66, 70, 78]],
      sand: [226, 210, 170],
    },
    credit: "Depths: EMODnet Bathymetry (CC BY 4.0)",
    creditShort: "Depths: EMODnet",
    landmarks,
  },

  crests: { energy, turned: turnedCrests },

  scene: {
    sky: [[0, "#0a1b36"], [0.5, "#2f4d74"], [0.82, "#c98f86"], [1, "#f5c69c"]],
    face: [[0, "#bff2ea"], [0.1, "#66d0ca"], [0.38, "#1a879e"], [0.72, "#0b4e6e"], [1, "#062c46"]],
    backdrop,
  },
};
