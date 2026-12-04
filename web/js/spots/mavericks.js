// Mavericks: a reef ridge off Pillar Point slows the swell, so crests bend in from both
// sides and the energy converges on the peak, like light through a lens.
//   q = 1 - c(20 m) / c(45 m)     speed contrast between the ridge and the water beside it
//   a = cos^4(dir - 280)          how well the swell lines up with the ridge
//   H = (1 + 2 q a) Ks Hs

import { Forecast, speeds, unit, wrapDeg } from "../physics.js";

const AXIS = 280;                 // bearing the ridge's seaward nose points to
const RIDGE_DEPTH = 20;
const SIDE_DEPTH = 45;
const LENS = 2;
const POINT = [430, 200];
const RADAR = [390, 630];

const contrast = (period) => 1 - speeds(period, RIDGE_DEPTH)[0] / speeds(period, SIDE_DEPTH)[0];
const alignment = (direction) => Math.max(Math.cos(wrapDeg(direction - AXIS) * Math.PI / 180), 0) ** 4;

// Energy squeezed from the sides into a beam that narrows onto the peak (no net gain across it)
function energy(x, y, fc) {
  const lens = fc.lens ??= { F: fc.gain * fc.gain - 1, D: unit(fc.direction - 180) };
  const [dx, dy] = lens.D;
  const u = x * dx + y * dy, v = -x * dy + y * dx;
  if (u > 400) return 1;
  const s = Math.max(-u, 0), w = 220 + 0.35 * s;
  const g = (t) => Math.exp(-t * t);
  const fade = Math.exp(-s / 3500) * (u > 0 ? 1 - u / 400 : 1);
  return 1 + lens.F * fade * (2 * g(v / w) - g(v / (2 * w)));
}

function landmarks(m) {
  const sm = m.small;
  const rot = 0.87;
  m.label("REEF RIDGE", 640, -560, { rotate: rot, align: "center", spacing: sm ? "3px" : "5px",
    font: `800 ${sm ? 11 : 14}px Inter, sans-serif`, color: "rgba(214,240,232,0.95)", shadow: true });
  if (!sm) m.label("8 to 10 m deep, slows the swell over it", 380, -800, { rotate: rot, align: "center",
    font: `500 ${sm ? 10 : 12}px Inter, sans-serif`, color: "rgba(214,240,232,0.8)", shadow: true });
  if (!sm) m.label("HALF MOON BAY", 1250, 1500, { align: "center", spacing: "3px", font: "700 12px Inter, sans-serif", color: "rgba(230,240,238,0.7)" });
  m.beach("Pillar Point Harbor", [1600, 800], "right");
  radar(m, RADAR);
  if (!sm) m.label("radar dome", RADAR[0] - 90, RADAR[1] + 40, { align: "right", font: "500 11px Inter, sans-serif", color: "rgba(230,240,238,0.75)" });
  m.beach("Pillar Point", POINT, "right");
}

function radar(m, at) {
  const ctx = m.ctx, [x, y] = m.toScreen(at[0], at[1]);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 5;
  ctx.fillStyle = "#f4f6f4";
  ctx.beginPath(); ctx.arc(x, y, 6, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.fillRect(x - 4, y, 8, 3);
  ctx.restore();
}

// Pillar Point bluff with the radar dome, the harbour breakwater and fog-pale hills behind
function backdrop(ctx, g, bx, by) {
  ctx.fillStyle = "rgba(150,164,166,0.55)";
  ctx.beginPath();
  ctx.moveTo(bx - 900, by);
  ctx.bezierCurveTo(bx - 760, by - 120, bx - 520, by - 128, bx - 360, by - 96);
  ctx.bezierCurveTo(bx - 200, by - 70, bx + 120, by - 92, bx + 320, by - 70);
  ctx.bezierCurveTo(bx + 460, by - 56, bx + 600, by - 30, bx + 700, by);
  ctx.closePath();
  ctx.fill();
  const grad = ctx.createLinearGradient(0, by - 70, 0, by);
  grad.addColorStop(0, "rgba(64,80,82,0.95)");
  grad.addColorStop(1, "rgba(120,132,130,0.9)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(bx - 760, by);
  ctx.lineTo(bx - 760, by - 46);
  ctx.bezierCurveTo(bx - 520, by - 56, bx - 220, by - 62, bx - 70, by - 56);
  ctx.bezierCurveTo(bx - 20, by - 54, bx + 10, by - 40, bx + 34, by);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(70,84,86,0.9)";
  ctx.fillRect(bx + 40, by - 5, 300, 5);
  ctx.fillStyle = "#eef1ee";
  ctx.beginPath(); ctx.arc(bx - 190, by - 64, 11, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.fillRect(bx - 196, by - 64, 12, 6);
}

export default {
  id: "mavericks",
  name: "Mavericks",
  region: "Half Moon Bay, California",
  tagline: "Ridge lens",
  feature: "ridge",
  peak: [0, 0],
  pin: { lat: 37.49, lon: -122.50, label: "right" },
  icon: '<path class="wave ray" d="M6 1V13L16 26M11 1V13L16 26M21 1V13L16 26M26 1V13L16 26"/>'
    + '<ellipse class="shallow" cx="16" cy="13" rx="12.5" ry="4.5"/>'
    + '<circle class="peak" cx="16" cy="26" r="2.6"/>',
  swell: { period: [8, 22, 1], dir: [230, 330, 5], size: [1, 7, 0.5] },
  demo: { period: 18, dir: 285, size: 5 },
  barTop: 22,

  forecast(period, direction, h0) {
    const q = contrast(period), a = alignment(direction);
    return new Forecast({ period, direction, h0, gain: 1 + LENS * q * a, contrast: q, alignment: a,
      plungeFrom: 13, lip: 1.2, peel: 0.9 });
  },

  explain(fc) {
    let msg;
    if (fc.gain >= 1.45) msg = "The ridge slows the swell over it, so the crests bend in from both sides and meet at the peak.";
    else if (fc.contrast < 0.2) msg = "Short swell hardly feels the ridge, so the crests stay almost straight and little is focused.";
    else if (fc.alignment < 0.5) msg = wrapDeg(fc.direction - AXIS) < 0
      ? "From the southwest the swell crosses the ridge at an angle, so it bends away from the peak."
      : "From the northwest the swell runs in along the coast and misses the ridge's nose.";
    else msg = fc.alignment < 0.9
      ? "The ridge bends the crests toward the peak. Swell from the west meets its nose head-on and focuses more."
      : "The ridge bends the crests toward the peak. Longer swell feels it from deeper water and focuses more.";
    if (fc.setWave().breaker === "plunging") msg += " Long swell breaks heavy and hollow: look for the barrel.";
    return msg;
  },

  finalFact(fc) {
    const gain = fc.featureGain;
    return gain >= 1.2
      ? `The ridge focused your waves to ${gain.toFixed(1)}x the height of a plain coast.`
      : "This swell barely felt the ridge. Try a long swell from the west.";
  },

  map: {
    center: [-300, -150],
    span: [5000, 4400],
    ring: { center: [0, 0], radius: 2000 },
    peakSide: (small) => (small ? "left" : "right"),
    depthTicks: [5, 10, 20, 30, 50],
    steep: [0.04, 0.15],
    fade: [500, 1500],
    theme: {
      water: [[0, [160, 222, 204]], [0.3, [84, 160, 156]], [0.62, [36, 92, 104]], [1, [12, 34, 46]]],
      deep: 120,
      land: [[34, 44, 46], [72, 84, 80]],
      high: 60,
      sand: [214, 204, 172],
    },
    landmarks,
  },

  crests: { energy },

  scene: {
    sky: [[0, "#26323c"], [0.5, "#5f6f78"], [0.82, "#a9b4b6"], [1, "#d3d8d4"]],
    sun: { x: 0.7, glow: [226, 232, 228], disc: "rgba(246,246,236,0.75)", size: 22 },
    clouds: 0.8,
    cloudTint: [228, 234, 234],
    haze: [208, 216, 214],
    face: [[0, "#cde6dd"], [0.1, "#84b5aa"], [0.38, "#3b7a78"], [0.72, "#1e4d55"], [1, "#0f2e36"]],
    flats: ["#2b5a61", "#0c2026"],
    backdrop,
  },
};
