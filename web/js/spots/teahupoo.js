// Teahupo'o: the seafloor climbs from hundreds of metres to a shallow reef in a few hundred,
// so the swell arrives with its deep-water energy and throws a thick lip over the reef.
//   gain  = Kf(W_reef) Kr (1 + F) (1.2 / 0.78)^(1/4)    plainGain = Kf(W_plain)
//   Kf(W) = exp(-0.006 W/km)       bottom friction over the distance W where h < L0 / 2
//                                  (from the grid at the reef, W = L0 / 2 / 0.01 on a gentle beach)
//   Kr    = sqrt(cos a0 / cos a)   refraction, a0 / a: angle to the reef face offshore / breaking (Snell)
//   F     = 0.45 (1 - c_pass / c0) e^(-(a0 / 18)^2)   focusing by the deep pass
//   1.2 / 0.78: breaker index on a steep reef vs a gentle beach (shallow-water breaking
//   height grows as gamma^(1/5), and through breakAt as gain^(4/5))
//   lip   = 0.75 + 0.25 (H_set / h_reef) sqrt(T / 14), clamped to 1..1.6

import { Forecast, G, GAMMA, compass, deepWavelength, depth, speeds, unit, wrapDeg } from "../physics.js";
import { smooth } from "../map.js";

const REEF_FACING = 210;       // seaward normal of the reef at the peak
const REEF_DEPTH = 4.4;        // reef at the peak (m)
const BREAK_DEPTH = 6;         // where the refraction angle is taken (m)
const PASS_DEPTH = 40;
const GAMMA_REEF = 1.2;
const PLAIN_SLOPE = 0.01;
const FRICTION = 0.006;        // height lost per km of shoaling distance
const PASS = [420, -110];
const VILLAGE = [-1550, 2000];
// reef crest, west to east (from the depth grid)
const REEF = [[-2500, 1925], [-2000, 1450], [-1500, 950], [-1250, 575], [-1000, 400], [-500, 225],
              [-250, 160], [0, 0], [300, -120], [550, -230], [1000, -325], [1500, -350], [2000, -425], [2500, -500]];

function reefY(x) {
  for (let i = 1; i < REEF.length; i++) {
    const [xa, ya] = REEF[i - 1], [xb, yb] = REEF[i];
    if (x <= xb) return ya + (yb - ya) * Math.min(Math.max((x - xa) / (xb - xa), 0), 1);
  }
  return REEF[REEF.length - 1][1];
}

const friction = (km) => Math.exp(-FRICTION * km);

// Distance (km) from the peak out along the swell to where the swell first feels the bottom
function reefRun(period, direction) {
  const half = deepWavelength(period) / 2, [ux, uy] = unit(direction);
  for (let r = 0; r <= 3000; r += 25) if (depth(r * ux, r * uy) >= half) return r / 1000;
  return 3;
}

function swellFacts(period, direction) {
  const a0 = Math.abs(wrapDeg(direction - REEF_FACING));
  const c0 = G * period / (2 * Math.PI);
  const sinA = Math.sin(a0 * Math.PI / 180) * speeds(period, BREAK_DEPTH)[0] / c0;
  const refraction = Math.sqrt(Math.cos(a0 * Math.PI / 180) / Math.sqrt(1 - sinA * sinA));
  const focus = 0.45 * (1 - speeds(period, PASS_DEPTH)[0] / c0) * Math.exp(-((a0 / 18) ** 2));
  const reefKm = reefRun(period, direction);
  const plainKm = deepWavelength(period) / 2 / PLAIN_SLOPE / 1000;
  return { angle: a0, refraction, focus, reefKm, plainKm, reefKf: friction(reefKm), plainKf: friction(plainKm) };
}

// The land grid is blocky: soften it a little for the relief shading
function smoothLand(x, y) {
  const v = depth(x, y);
  if (v > 0) return v;
  let sum = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) sum += depth(x + 150 * i, y + 150 * j);
  return Math.min(sum / 9, -0.1);
}

// Crests break on the reef: dim in the lagoon, bright where the pass focuses them
function energy(x, y, fc) {
  const behind = smooth(-20, 60, y - reefY(x));
  const blob = Math.exp(-0.5 * ((x + 60) ** 2 + (y + 60) ** 2) / 260 ** 2);
  return (1 + 7 * fc.focus * blob) * (1 - 0.7 * behind);
}

function landmarks(m) {
  const sm = m.small;
  const soft = "rgba(220,250,250,0.85)";
  m.label("REEF", -1100, 330, { rotate: 0.6, align: "center", spacing: sm ? "3px" : "5px",
    font: `800 ${sm ? 11 : 14}px Inter, sans-serif`, color: "rgba(200,244,255,0.95)", shadow: true });
  m.label("drops to 500 m within 1 km", -1100 - (sm ? 160 : 120), 330 - (sm ? 230 : 170), { rotate: 0.6, align: "center",
    font: `500 ${sm ? 10 : 12}px Inter, sans-serif`, color: "rgba(200,244,255,0.8)", shadow: true });
  m.label("Havae Pass", PASS[0] + 90, PASS[1] + 130, { font: `600 ${sm ? 10 : 12}px Inter, sans-serif`, color: soft, shadow: true });
  m.label("Lagoon", -300, 700, { align: "center", font: `italic 600 ${sm ? 11 : 13}px Inter, sans-serif`, color: "rgba(10,60,70,0.75)" });
  m.label("TAHITI ITI", 900, 1500, { align: "center", spacing: "3px", font: "700 12px Inter, sans-serif", color: "rgba(230,240,230,0.7)" });
  const [vx, vy] = m.toScreen(VILLAGE[0], VILLAGE[1]);
  if (vy > 70 || vx > 400) m.beach("Teahupo'o", VILLAGE, "right");
}

// Jagged green volcanic peaks of Tahiti Iti with a band of mist
function backdrop(ctx, g, anchor, by) {
  const k = Math.min(Math.max(g.view.w / 1280, 0.45), 1);
  const X = (x) => anchor + (1 - k) * 300 + k * x;
  const ridge = (pts, top, bottom) => {
    const grad = ctx.createLinearGradient(0, by - 180, 0, by);
    grad.addColorStop(0, top);
    grad.addColorStop(1, bottom);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(X(pts[0][0]), by);
    ctx.lineTo(X(pts[0][0]), by - pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const [x0, h0] = pts[i - 1], [x1, h1] = pts[i];
      const up = h1 > h0, lo = Math.min(h0, h1), d = Math.abs(h1 - h0);
      ctx.quadraticCurveTo(X(x0 + (x1 - x0) * (up ? 0.65 : 0.35)), by - lo - 0.25 * d, X(x1), by - h1);
    }
    ctx.lineTo(X(pts[pts.length - 1][0]), by);
    ctx.closePath();
    ctx.fill();
  };
  ridge([[-1100, 36], [-860, 44], [-700, 52], [-560, 70], [-470, 96], [-430, 90], [-380, 128], [-350, 122],
         [-300, 170], [-280, 164], [-250, 186], [-215, 150], [-190, 158], [-150, 120], [-110, 132], [-60, 96],
         [0, 104], [60, 74], [150, 62], [260, 44], [400, 28], [560, 14], [720, 0]],
        "rgba(92,132,124,0.9)", "rgba(176,190,170,0.85)");
  const mist = ctx.createLinearGradient(0, by - 96, 0, by - 44);
  mist.addColorStop(0, "rgba(255,242,224,0)");
  mist.addColorStop(0.5, "rgba(255,242,224,0.4)");
  mist.addColorStop(1, "rgba(255,242,224,0)");
  ctx.fillStyle = mist;
  ctx.fillRect(X(-1100), by - 96, X(900) - X(-1100), 52);
  ridge([[-1100, 24], [-820, 30], [-640, 40], [-520, 58], [-440, 52], [-360, 80], [-300, 70], [-240, 92],
         [-200, 76], [-130, 60], [-60, 64], [20, 44], [120, 30], [240, 16], [380, 0]],
        "rgba(30,74,58,0.96)", "rgba(66,108,84,0.94)");
}

export default {
  id: "teahupoo",
  name: "Teahupo'o",
  region: "Tahiti Iti, French Polynesia",
  tagline: "Reef slab",
  feature: "reef",
  peak: [0, 0],
  pin: { lat: -17.87, lon: -149.25, label: "below" },
  icon: '<path class="floor" d="M13.5 34L14.5 20.5L32 19.5V34Z"/>'
    + '<path class="wave thick" d="M1 15C6 15 8 13 10 11.5C12.5 9.5 17 9.5 18.5 12.5C19.5 14.5 17.5 16.5 15.5 15.5"/>'
    + '<path class="wave thin" d="M20 17Q25 19 31 17"/>',
  swell: { period: [6, 22, 1], dir: [170, 250, 5], size: [1, 5, 0.5] },
  demo: { period: 17, dir: 210, size: 4 },
  barTop: 15,

  forecast(period, direction, h0) {
    const f = swellFacts(period, direction);
    const gain = f.reefKf * f.refraction * (1 + f.focus) * (GAMMA_REEF / GAMMA) ** 0.25;
    const fc = new Forecast({ period, direction, h0, gain, plainGain: f.plainKf, plungeFrom: 9, ...f });
    const set = fc.setWave();
    fc.lip = Math.min(Math.max(0.75 + 0.25 * (set.height / REEF_DEPTH) * Math.sqrt(period / 14), 1), 1.6);
    return fc;
  },

  explain(fc) {
    const H = fc.setWave().height;
    let msg;
    if (fc.period < 10) msg = "Short swell slips past the deep slope and the pass, so the reef adds little.";
    else if (fc.angle > 25) msg = `From the ${compass(fc.direction)} the swell hits the reef at an angle and spreads along it.`;
    else if (fc.focus >= 0.1) msg = "Deep water runs right up to the reef, and the deep pass next to it focuses long swell onto the peak.";
    else msg = `Deep water runs right up to the reef, so the swell keeps its energy; a gentle beach would take ${Math.round((1 - fc.plainKf) * 100)}% off it.`;
    if (H > 1.6 * REEF_DEPTH) msg += ` ${["8", "11", "18"].includes(H.toFixed(0)) ? "An" : "A"} ${H.toFixed(0)} m wave hits ${REEF_DEPTH.toFixed(0)} m of reef: the whole water column throws forward in a thick lip.`;
    return msg;
  },

  finalFact(fc) {
    const gain = fc.featureGain;
    return gain >= 1.15
      ? `The ocean was still ${Math.round(deepWavelength(fc.period) / 2)} m deep just ${Math.round(fc.reefKm * 1000)} m from the reef, so your waves arrived almost at full strength.`
      : "This swell barely felt the reef. Try a long swell from the southwest.";
  },

  map: {
    center: [-350, 500],
    span: [3800, 3900],
    ring: { center: [0, 0], radius: 1000 },
    depthTicks: [2, 10, 50, 200, 500],
    steep: [0.35, 0.9],
    depthAt: smoothLand,
    fade: (x, y) => smooth(20, 160, depth(x, y)),
    theme: {
      water: [[0, [168, 246, 226]], [0.25, [70, 210, 206]], [0.48, [24, 132, 172]], [0.72, [12, 62, 116]], [1, [5, 20, 48]]],
      deep: 900,
      land: [[30, 62, 46], [50, 82, 60]],
      high: 480,
      sand: [238, 228, 192],
    },
    creditShort: "Depths: simplified model",
    landmarks,
  },

  crests: { energy },

  scene: {
    sky: [[0, "#14406a"], [0.45, "#4b86ad"], [0.8, "#e6c8a0"], [1, "#ffe4b8"]],
    sun: { x: 0.72, glow: [255, 236, 200], disc: "#fff8e6", size: 24 },
    clouds: 0.8,
    haze: [255, 232, 196],
    face: [[0, "#d4fcf4"], [0.1, "#80e8de"], [0.38, "#1ca8bb"], [0.72, "#0a6589"], [1, "#043a5c"]],
    flats: ["#0e6b88", "#032435"],
    backdrop,
  },
};
