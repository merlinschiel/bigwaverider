// Wave crests for the map: lines of equal travel time over the real depths (eikonal
// equation, fast sweeping). A spot can add a second set of crests ("turned" crests, for
// example swell a seafloor edge sends back) and an energy pattern for brightness.

import { bathymetry, depth, sampleGrid, speeds, unit } from "./physics.js";

// depth grid with a 1-cell Gaussian blur, cached on the grid
function smoothDepth() {
  const g = bathymetry();
  if (g.smoothed) return g.smoothed;
  const { nx, ny, h } = g;
  const k = [0.054, 0.242, 0.408, 0.242, 0.054];
  const a = Float32Array.from(h, (v) => Math.max(v, -5)), b = new Float32Array(a.length);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      let s = 0;
      for (let q = -2; q <= 2; q++) s += k[q + 2] * a[j * nx + Math.min(Math.max(i + q, 0), nx - 1)];
      b[j * nx + i] = s;
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      let s = 0;
      for (let q = -2; q <= 2; q++) s += k[q + 2] * b[Math.min(Math.max(j + q, 0), ny - 1) * nx + i];
      a[j * nx + i] = s;
    }
  }
  g.smoothed = a;
  return a;
}

// Arrival time (s) of a plane swell: |grad T| = 1 / c, fixed where it enters the grid
export function travelTime(period, direction) {
  const { nx, ny, x0, y0, dx } = bathymetry();
  const hs = smoothDepth();
  const [ux, uy] = unit(direction - 180);
  const cRef = speeds(period, 120)[0];
  const n = nx * ny;
  const T = new Float64Array(n).fill(Infinity);
  const f = new Float64Array(n);
  const sea = new Uint8Array(n), fixed = new Uint8Array(n);
  let aMin = Infinity;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      sea[p] = hs[p] > 1 ? 1 : 0;
      if (sea[p]) f[p] = dx / speeds(period, hs[p])[0];
      aMin = Math.min(aMin, (x0 + i * dx) * ux + (y0 + j * dx) * uy);
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (!sea[p]) continue;
      const along = (x0 + i * dx) * ux + (y0 + j * dx) * uy;
      const inflow = (i === 0 && ux > 0) || (i === nx - 1 && ux < 0) || (j === 0 && uy > 0) || (j === ny - 1 && uy < 0);
      if (along <= aMin + 2000 || inflow) { T[p] = (along - aMin) / cRef; fixed[p] = 1; }
    }
  }
  for (let iter = 0; iter < 3; iter++) {
    for (const [di, dj] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      for (let jj = 0; jj < ny; jj++) {
        const j = dj > 0 ? jj : ny - 1 - jj;
        for (let ii = 0; ii < nx; ii++) {
          const i = di > 0 ? ii : nx - 1 - ii;
          const p = j * nx + i;
          if (fixed[p] || !sea[p]) continue;
          const a = Math.min(i > 0 ? T[p - 1] : Infinity, i < nx - 1 ? T[p + 1] : Infinity);
          const b = Math.min(j > 0 ? T[p - nx] : Infinity, j < ny - 1 ? T[p + nx] : Infinity);
          if (a === Infinity && b === Infinity) continue;
          const fp = f[p];
          const t = Math.abs(a - b) >= fp ? Math.min(a, b) + fp : 0.5 * (a + b + Math.sqrt(2 * fp * fp - (a - b) ** 2));
          if (t < T[p]) T[p] = t;
        }
      }
    }
  }
  return T;
}

export class CrestField {
  // spot.crests (all optional):
  //   energy(x, y, fc)  relative wave energy, 1 = unchanged; drawn as crest brightness
  //   turned(fc, T)     { time(x, y) -> arrival time or NaN, peak: [x, y] or null,
  //                       strength: 0..1 } for a second crest set
  constructor(fc, spot) {
    this.period = fc.period;
    this.fc = fc;
    this.hooks = spot.crests || {};
    this.T = travelTime(fc.period, fc.direction);
    this.turned = this.hooks.turned ? this.hooks.turned(fc, this.T) : null;
    this.view = null;
  }

  get peak() { return this.turned?.peak; }

  setView(xa, xb, ya, yb, step) {
    const nx = Math.ceil((xb - xa) / step) + 1, ny = Math.ceil((yb - ya) / step) + 1;
    const n = nx * ny;
    const T = new Float32Array(n), Ev = new Float32Array(n), R = new Float32Array(n);
    const tr = this.turned, energy = this.hooks.energy;
    for (let j = 0; j < ny; j++) {
      const y = ya + j * step;
      for (let i = 0; i < nx; i++) {
        const x = xa + i * step, p = j * nx + i;
        const t = sampleGrid(this.T, x, y);
        const wet = Number.isFinite(t) && depth(x, y) > 0.5;
        T[p] = wet ? t : NaN;
        Ev[p] = energy ? energy(x, y, this.fc) : 1;
        R[p] = wet && tr ? tr.time(x, y) : NaN;
      }
    }
    this.view = { xa, ya, step, nx, ny, T: cells(T), R: cells(R) };

    function cells(F) {
      const idx = [], lo = [], hi = [], en = [];
      for (let j = 0; j < ny - 1; j++) {
        for (let i = 0; i < nx - 1; i++) {
          const p = j * nx + i;
          const a = F[p], b = F[p + 1], c = F[p + nx + 1], d = F[p + nx];
          if (Number.isNaN(a) || Number.isNaN(b) || Number.isNaN(c) || Number.isNaN(d)) continue;
          idx.push(p);
          lo.push(Math.min(a, b, c, d));
          hi.push(Math.max(a, b, c, d));
          en.push(0.25 * (Ev[p] + Ev[p + 1] + Ev[p + nx] + Ev[p + nx + 1]));
        }
      }
      return { F, idx: Int32Array.from(idx), lo: Float32Array.from(lo), hi: Float32Array.from(hi), en: Float32Array.from(en) };
    }
  }

  // Marching squares at times phase + k * period
  contours(field, phase, emit) {
    const { xa, ya, step, nx } = this.view;
    const { F, idx, lo, hi, en } = this.view[field], P = this.period;
    const pt = [0, 0, 0, 0, 0, 0, 0, 0];
    for (let q = 0; q < idx.length; q++) {
      let k = Math.ceil((lo[q] - phase) / P);
      const kEnd = Math.floor((hi[q] - phase) / P);
      if (k > kEnd) continue;
      const p = idx[q], i = p % nx, j = (p - i) / nx;
      const a = F[p], b = F[p + 1], c = F[p + nx + 1], d = F[p + nx];
      const x = xa + i * step, y = ya + j * step, e = en[q];
      for (; k <= kEnd; k++) {
        const L = phase + k * P;
        let m = 0;
        if ((a < L) !== (b < L)) { pt[m++] = x + step * (L - a) / (b - a); pt[m++] = y; }
        if ((b < L) !== (c < L)) { pt[m++] = x + step; pt[m++] = y + step * (L - b) / (c - b); }
        if ((c < L) !== (d < L)) { pt[m++] = x + step * (1 - (L - c) / (d - c)); pt[m++] = y + step; }
        if ((d < L) !== (a < L)) { pt[m++] = x; pt[m++] = y + step * (1 - (L - d) / (a - d)); }
        if (m >= 4) emit(pt[0], pt[1], pt[2], pt[3], e);
        if (m === 8) emit(pt[4], pt[5], pt[6], pt[7], e);
      }
    }
  }
}
