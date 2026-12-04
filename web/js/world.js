// World map spot picker on the home screen: land outline (Miller projection) with one pin per
// spot. The view fills its box and zooms in as far as the pins and their labels allow.

const NS = "http://www.w3.org/2000/svg";
const MARGIN = { lon: 28, lat: 14 };   // degrees of context around the spots on large maps
const PAD = 14;                        // px kept clear at the box edges
const COMPACT = 560;                   // px; narrower maps use smaller pins

const rad = Math.PI / 180;
const millerY = (lat) => -1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * rad)) / rad;

let worldData = null;
export function loadWorld() {
  worldData ??= fetch("data/world.json").then((r) => {
    if (!r.ok) throw new Error(`world.json: ${r.status}`);
    return r.json();
  });
  return worldData;
}

// Extents of a pin around its anchor (the badge centre) for each label side
function extents(side, w, h, r) {
  if (side === "left") return [-(w - r), r, -h / 2, h / 2];
  if (side === "above") return [-w / 2, w / 2, -(h - r), r];
  if (side === "below") return [-w / 2, w / 2, -r, h - r];
  if (side === "above-left") return [-(w - r), r, -(h - r), r];
  return [-r, w - r, -h / 2, h / 2];
}

// Largest scale up to sMax at which every item (p * s + lo .. p * s + hi) fits in size
function fit(items, size, sMax) {
  const span = (s) => {
    let lo = Infinity, hi = -Infinity;
    for (const it of items) { lo = Math.min(lo, it.p * s + it.lo); hi = Math.max(hi, it.p * s + it.hi); }
    return [lo, hi];
  };
  let s = sMax;
  for (let i = 0; i < 60; i++) {
    const [lo, hi] = span(s);
    if (hi - lo <= size) break;
    s *= 0.96;
  }
  return s;
}

export class WorldMap {
  constructor(box, spots) {
    this.box = box;
    this.spots = spots;
    this.svg = document.createElementNS(NS, "svg");
    this.svg.setAttribute("aria-hidden", "true");
    box.appendChild(this.svg);
    this.pins = new Map();
    for (const spot of spots) this.pins.set(spot, this.makePin(spot));
    loadWorld().then((data) => this.drawLand(data)).catch(() => {});
    new ResizeObserver(() => this.layout()).observe(box);
    document.fonts?.ready.then(() => this.layout());
  }

  makePin(spot) {
    const b = document.createElement("button");
    b.className = "pin";
    b.dataset.spot = spot.id;
    b.setAttribute("aria-label", `${spot.name}, ${spot.region}`);
    b.innerHTML = `<i><svg viewBox="0 0 32 32">${spot.icon}</svg></i><span><b></b><em></em><small></small></span>`;
    b.querySelector("b").textContent = spot.name;
    b.querySelector("em").textContent = spot.tagline;
    this.box.appendChild(b);
    return b;
  }

  setBest(spot, best, current) {
    const b = this.pins.get(spot);
    b.querySelector("small").textContent = best ? `Best ${best.toLocaleString()}` : "";
    b.classList.toggle("current", current);
    this.layout();
  }

  drawLand(data) {
    let d = "";
    for (const ring of data.rings) {
      for (let i = 0; i < ring.length; i += 2) {
        const x = ring[i] / 10, y = millerY(ring[i + 1] / 10);
        d += `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      d += "Z";
    }
    const lines = [];
    for (let lon = -540; lon <= 540; lon += 30) lines.push(`M${lon} ${millerY(85)}V${millerY(-85)}`);
    for (let lat = -60; lat <= 60; lat += 30) lines.push(`M-540 ${millerY(lat).toFixed(1)}H540`);
    this.svg.innerHTML = `<path class="grid" d="${lines.join("")}"/>`
      + `<path class="equator" d="M-540 0H540"/>`
      + `<defs><path id="world-land" d="${d}"/></defs>`
      + [-360, 0, 360].map((dx) => `<use class="land" href="#world-land" x="${dx}"/>`).join("");
  }

  layout() {
    const w = this.box.clientWidth, h = this.box.clientHeight;
    if (!w || !h) return;
    const compact = w < COMPACT;
    this.box.classList.toggle("compact", compact);
    const xs = [], ys = [];
    for (const [spot, b] of this.pins) {
      const side = typeof spot.pin.label === "function" ? spot.pin.label(compact) : spot.pin.label || "right";
      b.className = `pin ${side}` + (b.classList.contains("current") ? " current" : "");
      const r = b.firstChild.offsetWidth / 2;
      const [l, rt, t, bt] = extents(side, b.offsetWidth, b.offsetHeight, r);
      xs.push({ p: spot.pin.lon, lo: l, hi: rt });
      ys.push({ p: millerY(spot.pin.lat), lo: t, hi: bt });
    }
    const lonSpan = Math.max(...xs.map((it) => it.p)) - Math.min(...xs.map((it) => it.p)) + 2 * MARGIN.lon;
    const lats = this.spots.map((s) => s.pin.lat);
    const latSpan = millerY(Math.min(...lats) - MARGIN.lat) - millerY(Math.max(...lats) + MARGIN.lat);
    const sMax = Math.min(w / lonSpan, h / latSpan);
    const s = Math.min(fit(xs, w - 2 * PAD, sMax), fit(ys, h - 2 * PAD, sMax));
    const centre = (items, size) => {
      const lo = Math.min(...items.map((it) => it.p * s + it.lo));
      const hi = Math.max(...items.map((it) => it.p * s + it.hi));
      return (size - lo - hi) / 2;
    };
    const ox = centre(xs, w), oy = centre(ys, h);
    this.svg.setAttribute("viewBox", `${-ox / s} ${-oy / s} ${w / s} ${h / s}`);
    for (const [spot, b] of this.pins) {
      b.style.left = `${spot.pin.lon * s + ox}px`;
      b.style.top = `${millerY(spot.pin.lat) * s + oy}px`;
    }
  }
}
