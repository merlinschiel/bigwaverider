// Jeffreys Bay: swell bends round the point onto the reef and peels along it.
//   sin(a1) / c1 = sin(a0) / c0     Snell, first over the shelf off the point (facing 170), then the reef (facing 110)
//   H = Kr Ks Hs,  Kr = sqrt(cos a0 / cos a1) per step: bending spreads the crest
// b = angle between crest and reef at the ledge. Below CLOSEOUT the whole wall breaks at once and only the
// broken wave is left to ride; above it the break runs along the crest at c / tan b (scaled to the game).
// Without the point: the same swell on a straight beach facing the open bay, where it always closes out.

import { Forecast, G, coastDist, ramp, speeds, wrapDeg } from "../physics.js";
import { smooth } from "../map.js";

const REEF_NORMAL = 110;     // the reef runs 020
const BAY_NORMAL = 170;
const BAY_DEPTH = 10;        // m
const LEDGE_DEPTH = 7;       // reef ledge about 115 m out (m)
const CLOSEOUT = 53;         // deg
const BROKEN = 0.4;          // share of a closed-out wave left to ride
const SECTIONS = [
  ["Boneyards", -160, -378], ["Supertubes", 0, 0], ["Impossibles", 172, 582],
  ["Tubes", 323, 1059], ["The Point", 569, 1812],
];

const RAD = Math.PI / 180;
const cot = (deg) => 1 / Math.tan(deg * RAD);

// One Snell step across straight depth contours: new angle to the contour normal, and Kr
function refract(angle, cFrom, cTo) {
  if (Math.abs(angle) >= 89) return null;
  const out = Math.asin(Math.sin(angle * RAD) * cTo / cFrom) / RAD;
  return { angle: out, kr: Math.sqrt(Math.cos(angle * RAD) / Math.cos(out * RAD)) };
}

const surfable = (beta) => BROKEN + (1 - BROKEN) * ramp(CLOSEOUT - 3, CLOSEOUT + 1.5, beta);

function approach(period, direction) {
  const c0 = G * period / (2 * Math.PI);
  const cBay = speeds(period, BAY_DEPTH)[0], cLedge = speeds(period, LEDGE_DEPTH)[0];
  const a0 = wrapDeg(direction - BAY_NORMAL);
  const straight = refract(a0, c0, cLedge);
  const plain = straight ? straight.kr * surfable(Math.abs(straight.angle)) : 0;
  const bay = refract(a0, c0, cBay);
  const reef = bay && refract(BAY_NORMAL + bay.angle - REEF_NORMAL, cBay, cLedge);
  if (!reef) return { kr: 0, beta: 90, plain, state: "blocked" };
  const beta = reef.angle, kr = bay.kr * reef.kr;
  const state = beta < CLOSEOUT - 1 ? "closeout" : beta < CLOSEOUT + 3 ? "perfect" : "slow";
  return { kr, beta, plain, state };
}

// Crests brighten along the reef ledge from Boneyards to the Point, most when the wave peels well
function energy(x, y, fc) {
  const d = coastDist(x, y), along = 0.342 * x + 0.94 * y;
  const band = smooth(30, 90, d) * (1 - smooth(220, 360, d)) * smooth(-750, -400, along) * (1 - smooth(1900, 2300, along));
  return 1 + band * ({ perfect: 1.4, closeout: 0.8, slow: 0.5 }[fc.state] || 0);
}

function landmarks(m) {
  const ctx = m.ctx, sm = m.small;
  const font = `600 ${sm ? 11 : 12}px Inter, sans-serif`;
  for (const [name, x, y] of SECTIONS) {
    if (sm && name === "Impossibles") continue;
    const [px, py] = m.toScreen(x, y);
    ctx.fillStyle = "rgba(255,244,220,0.95)";
    ctx.strokeStyle = "rgba(6,20,35,0.7)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const gap = name === "Supertubes" && m.forecast ? 34 : 9;
    m.label(name, x + gap / m.scale, y, { font, color: "rgba(255,244,220,0.95)", shadow: true });
  }
  m.label("JEFFREYS BAY", -700, 1700, { align: "center", spacing: "3px",
    font: "700 12px Inter, sans-serif", color: "rgba(244,232,210,0.75)" });
  if (!sm) m.beach("Main Beach", [924, 2612], "right");
}

function aloe(ctx, x, y, s) {
  ctx.strokeStyle = "rgba(52,60,44,0.95)";
  ctx.lineCap = "round";
  ctx.lineWidth = 2.2 * s;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 14 * s); ctx.stroke();
  ctx.lineWidth = 1.6 * s;
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.42;
    ctx.beginPath();
    ctx.moveTo(x, y - 14 * s);
    ctx.quadraticCurveTo(x + Math.sin(a) * 6 * s, y - 20 * s, x + Math.sin(a) * 10 * s, y - 14 * s - Math.cos(a) * 7 * s);
    ctx.stroke();
  }
  ctx.lineWidth = 1.2 * s;
  for (const dx of [-3, 2]) {
    ctx.strokeStyle = "rgba(52,60,44,0.95)";
    ctx.beginPath(); ctx.moveTo(x + dx * s * 0.5, y - 16 * s); ctx.lineTo(x + dx * s, y - 30 * s); ctx.stroke();
    ctx.strokeStyle = "rgba(226,104,58,0.95)";
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath(); ctx.moveTo(x + dx * s, y - 27 * s); ctx.lineTo(x + dx * s, y - 33 * s); ctx.stroke();
    ctx.lineWidth = 1.2 * s;
  }
}

// Low dunes and scrub hills, aloes and the low houses of the town
function backdrop(ctx, g, bx, by) {
  ctx.fillStyle = "rgba(146,150,150,0.75)";
  ctx.beginPath();
  ctx.moveTo(bx - 1000, by);
  ctx.bezierCurveTo(bx - 760, by - 40, bx - 520, by - 62, bx - 300, by - 46);
  ctx.bezierCurveTo(bx - 120, by - 34, bx + 160, by - 54, bx + 420, by - 40);
  ctx.bezierCurveTo(bx + 700, by - 26, bx + 1000, by - 30, bx + 1300, by - 10);
  ctx.lineTo(bx + 1300, by);
  ctx.closePath();
  ctx.fill();

  const grad = ctx.createLinearGradient(0, by - 34, 0, by);
  grad.addColorStop(0, "rgba(112,110,82,0.97)");
  grad.addColorStop(1, "rgba(200,176,132,0.97)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(bx - 900, by);
  ctx.bezierCurveTo(bx - 760, by - 22, bx - 600, by - 30, bx - 460, by - 24);
  ctx.bezierCurveTo(bx - 330, by - 18, bx - 200, by - 30, bx - 40, by - 26);
  ctx.bezierCurveTo(bx + 120, by - 22, bx + 300, by - 18, bx + 520, by - 22);
  ctx.bezierCurveTo(bx + 760, by - 26, bx + 980, by - 14, bx + 1200, by);
  ctx.closePath();
  ctx.fill();

  for (let i = 0; i < 9; i++) {
    const hx = bx + 260 + i * 27 + (i % 3) * 5, w = 16 + (i * 7) % 12, h = 7 + (i * 5) % 8;
    ctx.fillStyle = i % 2 ? "rgba(236,226,206,0.95)" : "rgba(222,210,188,0.95)";
    ctx.fillRect(hx, by - 20 - h, w, h);
    ctx.fillStyle = "rgba(150,120,96,0.6)";
    ctx.fillRect(hx, by - 20 - h, w, 2);
  }
  for (const [ax, s] of [[-620, 1.2], [-560, 0.9], [-210, 1.1], [90, 1], [700, 1]]) aloe(ctx, bx + ax, by - 18, s);
}

export default {
  id: "jbay",
  name: "Jeffreys Bay",
  region: "Eastern Cape, South Africa",
  tagline: "Point break",
  feature: "point",
  peak: [0, 0],
  pin: { lat: -34.03, lon: 24.93, label: "left" },
  icon: '<path class="land" d="M16 -1C15 4 13 7 14 9C20 14 26 20 33 26V-1Z"/>'
    + '<path class="wave" d="M8.1 10A6 6 0 0 0 17.9 13.6M3.2 10.9A11 11 0 0 0 21.1 17.4M-1.8 11.8A16 16 0 0 0 24.3 21.3"/>',
  swell: { period: [8, 20, 1], dir: [160, 260, 5], size: [1, 5, 0.5] },
  demo: { period: 16, dir: 210, size: 3.5 },
  barTop: 8,

  forecast(period, direction, h0) {
    const a = approach(period, direction);
    const fast = (cot(a.beta) - cot(60)) / (cot(50) - cot(60));
    return new Forecast({
      period, direction, h0, ...a,
      gain: Math.max(a.kr * surfable(a.beta), 0.02),
      plainGain: Math.max(a.plain, 0.02),
      plungeFrom: 13, lip: 0.7,
      peel: 0.8 + 0.6 * Math.min(Math.max(fast, 0), 1),
    });
  },

  explain(fc) {
    if (fc.state === "blocked") {
      return fc.period < 13
        ? "Short swell hardly bends, so from here it runs past the point and misses the reef."
        : "From this far west the swell cannot bend round the point to reach the reef.";
    }
    if (fc.state === "closeout") return "The crests hit the reef almost square, so the whole wall breaks at once: a closeout.";
    let msg;
    if (fc.state === "perfect") msg = "The swell bends round the point and meets the reef at just the right angle: a long, fast wall.";
    else if (fc.kr >= 0.45) msg = "The swell has to bend so far to reach the reef that the wave peels slowly.";
    else msg = "The swell has to bend so far round the point that it spreads thin: small, slow waves.";
    if (fc.setWave().breaker === "plunging") msg += " Long swell breaks hollow: look for the tube.";
    return msg;
  },

  finalFact(fc) {
    if (fc.state === "perfect") {
      const run = fc.setWave().speed / Math.sin(fc.beta * RAD) * 3.6;
      return `The break raced down the reef at about ${run.toFixed(0)} km/h, the speed you have to match here.`;
    }
    if (fc.state === "closeout") return "This swell closed out. Turn it further southwest so it peels along the reef.";
    if (fc.state === "blocked") return "This swell never reached the reef. Try a longer swell from the south-southwest.";
    return "This swell peeled slowly and small. Try a longer swell, a little more from the south.";
  },

  map: {
    center: [340, 760],
    span: [3600, 4100],
    ring: { center: [400, 860], radius: 1650 },
    depthTicks: [2, 5, 10, 20],
    steep: [0.03, 0.09],
    fade: [350, 1300],
    theme: {
      water: [[0, [158, 234, 204]], [0.3, [64, 188, 182]], [0.62, [24, 106, 140]], [1, [10, 36, 64]]],
      deep: 60,
      land: [[40, 40, 40], [86, 80, 70]],
      sand: [238, 214, 162],
    },
    creditShort: "Depths: simplified model",
    landmarks,
  },

  crests: { energy },

  scene: {
    sky: [[0, "#2b5d8e"], [0.5, "#78a6cc"], [0.84, "#ecc89e"], [1, "#ffe4b4"]],
    sun: { x: 0.22, glow: [255, 228, 176], disc: "#fff7e0", size: 22 },
    clouds: 0.35,
    haze: [255, 226, 184],
    face: [[0, "#c6f6e2"], [0.1, "#70d9c2"], [0.38, "#1f979a"], [0.72, "#0c5b6e"], [1, "#063546"]],
    flats: ["#0f5d6e", "#041d29"],
    backdrop,
  },
};
