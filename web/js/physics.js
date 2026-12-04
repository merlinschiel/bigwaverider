// Wave physics shared by every spot. Spot-specific effects live in js/spots/<id>.js.
//   w^2 = g k tanh(k h)        dispersion
//   H = gain Ks Hs             gain: what the spot's seafloor feature adds, Ks: shoaling
//   H_b = 0.78 h_b             breaking
// Coordinates in metres, x east, y north.

export const G = 9.81;
export const RHO = 1025;
export const GAMMA = 0.78;
export const SET_FACTOR = 1.8;          // biggest of ~1000 waves, x Hs
export const PLUNGE_PERIOD = 14;

const grids = new Map(), ready = new Map();
let bathy = null;

// Depth grid from tools/build_bathymetry.py, cached per spot. Does not activate it:
// loads can finish in any order, so callers activate with useBathymetry right before use.
export async function loadBathymetry(id) {
  if (!grids.has(id)) {
    const base = new URL(`../data/${id}/`, import.meta.url);
    const version = new URL(import.meta.url).search;
    const get = (name) => fetch(new URL(name + version, base)).then((r) => {
      if (!r.ok) throw new Error(`${id}/${name}: HTTP ${r.status}`);
      return r;
    });
    grids.set(id, Promise.all([
      get("bathymetry.json").then((r) => r.json()),
      get("bathymetry.bin").then((r) => r.arrayBuffer()),
    ]).then(([meta, bin]) => {
      const raw = new Int16Array(bin);
      const h = new Float32Array(raw.length);
      for (let i = 0; i < raw.length; i++) h[i] = raw[i] / 10;
      const g = { ...meta, id, h };
      g.coast = coastDistance(g);
      ready.set(id, g);
      return g;
    }).catch((err) => { grids.delete(id); throw err; }));
  }
  return grids.get(id);
}

// Make a loaded grid the one depth(), sampleGrid() and coastDist() read
export function useBathymetry(id) {
  const g = ready.get(id);
  if (!g) throw new Error(`Depth grid ${id} is not loaded`);
  bathy = g;
  return g;
}

export const bathymetry = () => bathy;

// Signed distance to the coastline per cell (m): positive at sea, negative on land
function coastDistance({ nx, ny, dx, h }) {
  const n = nx * ny, big = 1e9;
  const sea = new Float32Array(n), land = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    sea[p] = h[p] > 0 ? big : 0;
    land[p] = h[p] > 0 ? 0 : big;
  }
  const d1 = dx, d2 = dx * Math.SQRT2;
  for (const d of [sea, land]) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const p = j * nx + i;
        if (i > 0) d[p] = Math.min(d[p], d[p - 1] + d1);
        if (j > 0) {
          d[p] = Math.min(d[p], d[p - nx] + d1);
          if (i > 0) d[p] = Math.min(d[p], d[p - nx - 1] + d2);
          if (i < nx - 1) d[p] = Math.min(d[p], d[p - nx + 1] + d2);
        }
      }
    }
    for (let j = ny - 1; j >= 0; j--) {
      for (let i = nx - 1; i >= 0; i--) {
        const p = j * nx + i;
        if (i < nx - 1) d[p] = Math.min(d[p], d[p + 1] + d1);
        if (j < ny - 1) {
          d[p] = Math.min(d[p], d[p + nx] + d1);
          if (i < nx - 1) d[p] = Math.min(d[p], d[p + nx + 1] + d2);
          if (i > 0) d[p] = Math.min(d[p], d[p + nx - 1] + d2);
        }
      }
    }
  }
  const out = new Float32Array(n);
  for (let p = 0; p < n; p++) out[p] = h[p] > 0 ? Math.min(sea[p], big) : -Math.min(land[p], big);
  return out;
}

function cubicW(t, out) {
  const t2 = t * t, t3 = t2 * t;
  out[0] = -0.5 * t3 + t2 - 0.5 * t;
  out[1] = 1.5 * t3 - 2.5 * t2 + 1;
  out[2] = -1.5 * t3 + 2 * t2 + 0.5 * t;
  out[3] = 0.5 * t3 - 0.5 * t2;
}
const WX = new Float64Array(4), WY = new Float64Array(4);

export function depth(x, y) {
  const { x0, y0, dx, nx, ny, h } = bathy;
  const fx = Math.min(Math.max((x - x0) / dx, 1), nx - 2.001);
  const fy = Math.min(Math.max((y - y0) / dx, 1), ny - 2.001);
  const i = Math.floor(fx), j = Math.floor(fy);
  cubicW(fx - i, WX);
  cubicW(fy - j, WY);
  let v = 0;
  for (let b = 0; b < 4; b++) {
    const row = (j - 1 + b) * nx + i - 1;
    v += WY[b] * (WX[0] * h[row] + WX[1] * h[row + 1] + WX[2] * h[row + 2] + WX[3] * h[row + 3]);
  }
  return v;
}

// Bilinear sample of a per-cell field of the active grid; Infinity outside it
export function sampleGrid(F, x, y) {
  const { nx, ny, x0, y0, dx } = bathy;
  const fx = (x - x0) / dx, fy = (y - y0) / dx;
  if (fx < 0 || fy < 0 || fx >= nx - 1 || fy >= ny - 1) return Infinity;
  const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, p = j * nx + i;
  return (F[p] * (1 - tx) + F[p + 1] * tx) * (1 - ty) + (F[p + nx] * (1 - tx) + F[p + nx + 1] * tx) * ty;
}

// Distance to the coast (m), positive at sea and negative on land
export function coastDist(x, y) {
  const { nx, ny, x0, y0, dx, coast } = bathy;
  const fx = Math.min(Math.max((x - x0) / dx, 0), nx - 1.001);
  const fy = Math.min(Math.max((y - y0) / dx, 0), ny - 1.001);
  const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, p = j * nx + i;
  return (coast[p] * (1 - tx) + coast[p + 1] * tx) * (1 - ty) + (coast[p + nx] * (1 - tx) + coast[p + nx + 1] * tx) * ty;
}

export function wavenumber(period, h) {
  const w = 2 * Math.PI / period;
  h = Math.max(h, 0.05);
  const k0 = w * w / G;
  let k = k0 / Math.tanh((k0 * h) ** 0.75) ** (2 / 3);
  for (let i = 0; i < 2; i++) {
    const th = Math.tanh(k * h);
    const f = G * k * th - w * w;
    const df = G * th + G * k * h * (1 - th * th);
    k -= f / df;
  }
  return k;
}

export function speeds(period, h) {
  h = Math.max(h, 0.05);
  const k = wavenumber(period, h);
  const c = 2 * Math.PI / period / k;
  const kh = Math.min(k * h, 20);
  return [c, c * 0.5 * (1 + 2 * kh / Math.sinh(2 * kh))];
}

export const deepWavelength = (period) => G * period * period / (2 * Math.PI);
export const waveEnergy = (height) => RHO * G * height * height / 8;

export function compass(deg) {
  const names = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
                 "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return names[Math.floor(((deg % 360) + 360) % 360 / 22.5 + 0.5) % 16];
}

// Math angle (radians from +x, anticlockwise) of travel for a swell FROM `direction`
export function travelAngle(direction) {
  const bearing = (direction + 180) * Math.PI / 180;
  return Math.atan2(Math.cos(bearing), Math.sin(bearing));
}

// Unit vector (x east, y north) of a compass bearing
export const unit = (bearing) => [Math.sin(bearing * Math.PI / 180), Math.cos(bearing * Math.PI / 180)];

export const ramp = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
export const wrapDeg = (deg) => ((deg % 360) + 540) % 360 - 180;

export const LEVELS = [60, 48, 38, 30, 24, 19, 15, 12, 9.5, 7.5, 6, 4.5, 3.5, 2.5, 1.8, 1.2];

// Ks = sqrt(cg0 / cg)
export function shoaling(period, h) {
  const cg0 = 0.5 * G * period / (2 * Math.PI);
  return Math.sqrt(cg0 / speeds(period, h)[1]);
}

// [H_b, h_b] from heights at the LEVELS depths
function breakAt(hLevels) {
  for (let i = 0; i < LEVELS.length; i++) {
    const r = hLevels[i] / LEVELS[i];
    if (r >= GAMMA) {
      if (i === 0) return [hLevels[0], LEVELS[0]];
      const r0 = hLevels[i - 1] / LEVELS[i - 1];
      const f = (GAMMA - r0) / Math.max(r - r0, 1e-9);
      const d = LEVELS[i - 1] + f * (LEVELS[i] - LEVELS[i - 1]);
      return [GAMMA * d, d];
    }
  }
  const hb = hLevels[hLevels.length - 1];
  return [hb, hb / GAMMA];
}

// A swell at a spot. Spots fill in:
//   gain        height factor at the peak from the seafloor feature (1 = plain beach)
//   plainGain   the same without the feature, for the comparison bar (default 1)
//   plungeFrom  period (s) from which the wave breaks as a plunging barrel
//   lip, peel   surf view: barrel size and how fast the wave peels (1 = default)
// plus anything the spot's texts need.
export class Forecast {
  constructor(props) {
    Object.assign(this, { gain: 1, plainGain: 1, plungeFrom: PLUNGE_PERIOD, lip: 1, peel: 1 }, props);
  }

  wave(hOff = this.h0, feature = true) {
    const gain = feature ? this.gain : this.plainGain;
    const [hb, db] = breakAt(LEVELS.map((d) => gain * shoaling(this.period, d) * hOff));
    const breaker = this.period >= this.plungeFrom ? "plunging" : "spilling";
    return { height: hb, depth: db, speed: Math.sqrt(G * (db + hb)), breaker, lip: this.lip, peel: this.peel };
  }

  setWave(feature = true) { return this.wave(SET_FACTOR * this.h0, feature); }

  get featureGain() {
    return this.wave().height / Math.max(this.wave(this.h0, false).height, 0.1);
  }
}
