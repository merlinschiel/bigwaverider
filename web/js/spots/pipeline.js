// Pipeline: deep water runs right up to a shallow reef ledge, so the swell arrives with
// little loss, then shoals all at once and throws a hollow barrel.
//   Kr = sqrt(cos a)                       refraction on a straight coast, a = dir - 315
//   Kf = 1 / (1 + 0.066 f / m)             bottom friction on an approach of slope m
//   F  = 1 + 0.25 (1 - c(12.5 m) / c0) cos^2 a   long swell feels the shelf and bends onto the reef
//   H  = Kr F Kf(reef) Ks Hs,  plain beach: Kr Kf(beach) Ks Hs
//   xi = m cos a / sqrt(Hs / L0) > 0.5     plunging (surf similarity); the barrel grows with xi

import { Forecast, G, GAMMA, deepWavelength, depth, shoaling, speeds, wrapDeg } from "../physics.js";

const NORMAL = 315;              // the beach and the reef ledge face NW
const REEF_SLOPE = 0.08;         // First Reef ledge (the 25 m grid smooths it to about 0.04)
const BEACH_SLOPE = 0.01;        // plain sandy beach with a wide shallow approach
const FRICTION = 0.03;           // wave friction factor, same bottom for both
const SHELF_DEPTH = 12.5;        // outer reef shelf
const FOCUS = 0.25;
const PEAK = [0, 0];
const BEACH = [235, 85];
const SUNSET = [1080, 1290];

const rad = (d) => d * Math.PI / 180;
const friction = (slope) => 1 / (1 + (4 / (15 * Math.PI)) * GAMMA * FRICTION / slope);
const feel = (period) => 1 - speeds(period, SHELF_DEPTH)[0] / speeds(period, 1000)[0];

// Crest brightness: shoaling over the real depths, plus what the reef adds around the peak
function energy(x, y, fc) {
  fc.boost ??= fc.featureGain - 1;
  const h = depth(x, y);
  if (!(h > 0.5)) return 1;
  const near = Math.exp(-(x * x + y * y) / (2 * 260 * 260));
  return Math.min(shoaling(fc.period, h), 2) * (1 + 2 * fc.boost * near);
}

const along = -Math.PI / 4;      // text rotation along the coast (045)

function landmarks(m) {
  const sm = m.small;
  const reefFont = `700 ${sm ? 10 : 12}px Inter, sans-serif`;
  const reefColor = "rgba(230,252,250,0.9)";
  m.label("First Reef", 150, 230, { rotate: along, align: "center", font: reefFont, color: reefColor, shadow: true });
  m.label("Second Reef", -330, 330, { rotate: along, align: "center", font: reefFont, color: reefColor, shadow: true });
  m.label("Third Reef", -600, 680, { rotate: along, align: "center", font: reefFont, color: reefColor, shadow: true });
  if (!sm) m.label("Backdoor", -230, -170, { rotate: along, align: "center", font: "600 11px Inter, sans-serif",
    color: "rgba(230,252,250,0.8)", shadow: true });
  m.label("NORTH SHORE", 500, -450, { rotate: along, align: "center", spacing: "3px",
    font: "700 12px Inter, sans-serif", color: "rgba(236,246,240,0.7)" });
  m.beach("Ehukai Beach", BEACH, "right");
  if (m.toScreen(...SUNSET)[0] < m.size[0] - 8) m.beach("Sunset Point", SUNSET, "right");
}

const HOUSES = [[-520, 16, 8, "#f2eee2", "#8a6f5c"], [-468, 12, 7, "#dcebe6", "#5f7f86"],
  [-300, 18, 9, "#efe3c6", "#9a624c"], [-150, 13, 7, "#f2eee2", "#5f7f86"], [-30, 15, 8, "#e6e0d0", "#8a6f5c"]];
const PALMS = [[-610, 34, 6], [-560, 28, -4], [-400, 38, 8], [-350, 30, 3], [-230, 34, -5], [-190, 26, 4],
  [-90, 36, 7], [40, 30, -3], [95, 24, 5]];

function palm(ctx, x, y, h, lean) {
  const tx = x + lean, ty = y - h;
  ctx.strokeStyle = "#5c5546";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + lean * 0.1, y - h * 0.6, tx, ty); ctx.stroke();
  ctx.fillStyle = "#2c6a45";
  for (const a of [-2.9, -2.3, -1.6, -0.9, -0.25, 0.35]) {
    const len = 12 + h * 0.18, ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len * 0.5 + 6;
    const cx = tx + Math.cos(a) * len * 0.5, cy = ty - 4 + Math.sin(a) * len * 0.3;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(cx, cy - 2, ex, ey);
    ctx.quadraticCurveTo(cx, cy + 2, tx, ty + 1);
    ctx.fill();
  }
}

// Low green North Shore coast with palms and beach houses, mountains behind
function backdrop(ctx, g, bx, by) {
  ctx.fillStyle = "rgba(118,164,170,0.55)";
  ctx.beginPath();
  ctx.moveTo(bx - 780, by);
  ctx.bezierCurveTo(bx - 720, by - 62, bx - 600, by - 84, bx - 470, by - 66);
  ctx.bezierCurveTo(bx - 370, by - 52, bx - 290, by - 74, bx - 170, by - 58);
  ctx.bezierCurveTo(bx - 60, by - 44, bx + 120, by - 38, bx + 280, by - 14);
  ctx.lineTo(bx + 320, by);
  ctx.closePath();
  ctx.fill();
  const grad = ctx.createLinearGradient(0, by - 26, 0, by);
  grad.addColorStop(0, "#3f7c57");
  grad.addColorStop(1, "#649d6c");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(bx - 780, by);
  ctx.lineTo(bx - 780, by - 22);
  ctx.bezierCurveTo(bx - 500, by - 25, bx - 200, by - 22, bx + 40, by - 17);
  ctx.bezierCurveTo(bx + 170, by - 14, bx + 270, by - 10, bx + 360, by);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#efe2b8";
  ctx.beginPath();
  ctx.moveTo(bx - 780, by - 6);
  ctx.lineTo(bx - 780, by - 10);
  ctx.lineTo(bx + 200, by - 10);
  ctx.quadraticCurveTo(bx + 290, by - 9, bx + 360, by - 6);
  ctx.closePath();
  ctx.fill();
  for (const [dx, w, h, wall, roof] of HOUSES) {
    const x = bx + dx, y = by - 10;
    ctx.fillStyle = wall;
    ctx.fillRect(x, y - h, w, h);
    ctx.fillStyle = roof;
    ctx.beginPath(); ctx.moveTo(x - 2, y - h); ctx.lineTo(x + w / 2, y - h - 5); ctx.lineTo(x + w + 2, y - h); ctx.closePath(); ctx.fill();
  }
  ctx.lineCap = "round";
  for (const [dx, h, lean] of PALMS) palm(ctx, bx + dx, by - 9, h, lean);
}

export default {
  id: "pipeline",
  name: "Pipeline",
  region: "North Shore, Oahu",
  tagline: "Reef ledge",
  feature: "reef",
  peak: PEAK,
  pin: { lat: 21.67, lon: -158.05, label: (compact) => (compact ? "above-left" : "above") },
  icon: '<path class="floor" d="M0 34V28L13 27.5L15.5 21L32 20V34Z"/>'
    + '<path class="wave" d="M1 18C8 18 11 12 13.5 9C16.5 5.5 22 5.5 24 9C26 12.5 23.5 15.5 20.5 14"/>',
  swell: { period: [8, 20, 1], dir: [270, 370, 5], size: [1, 4, 0.5] },
  demo: { period: 16, dir: 315, size: 3 },
  barTop: 12,

  forecast(period, direction, h0) {
    const angle = wrapDeg(direction - NORMAL);
    const cosA = Math.max(Math.cos(rad(angle)), 0.05);
    const kr = Math.sqrt(cosA);
    const felt = feel(period);
    const focus = 1 + FOCUS * felt * cosA * cosA;
    const slope = REEF_SLOPE * cosA;
    const xi = slope / Math.sqrt(h0 / deepWavelength(period));
    const plungeFrom = 0.5 * Math.sqrt(2 * Math.PI * h0 / G) / slope;
    return new Forecast({
      period, direction, h0, angle, felt, focus, xi,
      gain: kr * focus * friction(REEF_SLOPE),
      plainGain: kr * friction(BEACH_SLOPE),
      plungeFrom,
      lip: Math.min(Math.max(0.7 + 0.6 * xi, 1), 1.5),
      peel: 1.15,
    });
  },

  explain(fc) {
    const set = fc.setWave();
    let msg;
    if (set.depth > SHELF_DEPTH) msg = "Set waves this big already break further out, on Second and Third Reef.";
    else if (Math.abs(fc.angle) > 30) msg = fc.angle < 0
      ? "From the west the swell slides along the reef instead of hitting the ledge square on."
      : "From the north the swell hits the reef at an angle and favours the rights at Backdoor.";
    else if (fc.felt < 0.4) msg = "Short swell feels the reef late, so less of it bends onto the peak.";
    else msg = "Deep water runs right up to the reef, so the swell keeps its strength and jacks up on the ledge.";
    msg += set.breaker === "plunging" ? " It pitches into a hollow barrel." : " It crumbles instead of barrelling.";
    return msg;
  },

  finalFact(fc) {
    const gain = fc.featureGain.toFixed(1);
    if (Math.abs(fc.angle) > 20) return "This swell hit the reef at an angle. Try a long swell straight from the northwest.";
    if (fc.felt < 0.4) return `The reef made your waves ${gain}x bigger, and a longer swell would bend onto the peak even more.`;
    return `The reef made your waves ${gain}x bigger than a gently sloping beach would.`;
  },

  map: {
    center: [-420, 440],
    span: [2800, 2800],
    ring: { center: PEAK, radius: 1300 },
    depthTicks: [2, 5, 10, 20, 50, 100],
    steep: [0.05, 0.2],
    fade: [400, 1100],
    theme: {
      water: [[0, [168, 246, 228]], [0.3, [58, 204, 210]], [0.62, [22, 122, 170]], [1, [10, 40, 86]]],
      deep: 400,
      land: [[30, 46, 40], [66, 86, 72]],
      high: 120,
      sand: [242, 226, 176],
    },
    creditShort: "Depths: NOAA",
    landmarks,
  },

  crests: { energy },

  scene: {
    sky: [[0, "#1d6bb4"], [0.5, "#4a9fdc"], [0.82, "#9fd2ef"], [1, "#e4f3f2"]],
    sun: { x: 0.7, glow: [255, 250, 228], disc: "#fffbea", size: 24 },
    clouds: 0.55,
    haze: [232, 246, 248],
    face: [[0, "#d2fbf2"], [0.1, "#7ae6da"], [0.38, "#22aebb"], [0.72, "#0b6e8e"], [1, "#063c5c"]],
    flats: ["#11788f", "#042f48"],
    backdrop,
  },
};
