import { compass, loadBathymetry, useBathymetry, waveEnergy } from "./physics.js";
import { SwellMap } from "./map.js";
import { SurfGame } from "./surf.js";
import { SPOTS, spotById } from "./spots/index.js";
import * as lb from "./leaderboard.js";

const $ = (id) => document.getElementById(id);

// Offshore height of each wave in a session as a multiple of Hs; the last is the set wave
const SET_SEQUENCE = [1.0, 1.4, 1.8];
const WAVE_NAMES = ["Wave 1 of 3", "Wave 2 of 3", "Set wave"];
const DEMO_WAVE = { height: 16, speed: 19, breaker: "plunging", depth: 20 };

const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); }
    catch { return fallback; }
  },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
};
// keys from the single-spot version
for (const [from, to] of [["nazare-best", "bwr-best-nazare"], ["nazare-tutorial", "bwr-tutorial"], ["nazare-name", "bwr-name"]]) {
  if (store.get(to, null) === null && store.get(from, null) !== null) store.set(to, store.get(from));
}
const bestOf = (spot) => store.get(`bwr-best-${spot.id}`, 0);

const state = {
  screen: "home",
  overlay: null,
  spot: spotById(store.get("bwr-spot", "")) || SPOTS[0],
  swell: null,
  fc: null,
  locked: false,
  game: null,
  session: null,
  paused: false,
  endShown: false,
  keys: { up: false, down: false, left: false, right: false },
};

const sea = $("sea");
const ctx = sea.getContext("2d");
const view = { w: 1280, h: 720, scale: 1, dpr: 1 };

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = window.innerWidth, ch = window.innerHeight;
  sea.width = Math.round(cw * dpr);
  sea.height = Math.round(ch * dpr);
  view.scale = Math.min(ch / 720, cw / 560);
  view.w = cw / view.scale;
  view.h = ch / view.scale;
  view.dpr = dpr;
}
window.addEventListener("resize", resize);
resize();

state.game = new SurfGame(DEMO_WAVE, { demo: true, scene: state.spot.scene });

function show(screen) {
  state.screen = screen;
  for (const s of document.querySelectorAll(".screen")) s.classList.toggle("active", s.id === screen);
  if (document.activeElement) document.activeElement.blur();
  if (screen === "swell") enterSwell();
  if (screen === "home") { renderSpots(); preview(state.spot); }
}

function overlay(id) {
  state.overlay = id;
  for (const o of document.querySelectorAll(".overlay")) o.classList.toggle("active", o.id === id);
  if (document.activeElement) document.activeElement.blur();
}

for (const b of document.querySelectorAll("[data-go]")) {
  b.addEventListener("click", () => show(b.dataset.go));
}

// Home: one button per spot. Hovering one shows its wave behind the menu.
const spotList = $("spots");
function renderSpots() {
  spotList.innerHTML = "";
  for (const spot of SPOTS) {
    const b = document.createElement("button");
    b.className = "spot" + (spot === state.spot ? " current" : "");
    b.dataset.spot = spot.id;
    b.innerHTML = "<b></b><span></span><em></em>";
    b.children[0].textContent = spot.name;
    b.children[1].textContent = spot.region;
    const best = bestOf(spot);
    b.children[2].textContent = best ? `Best ${best.toLocaleString()}` : spot.tagline;
    b.addEventListener("click", () => pickSpot(spot));
    b.addEventListener("pointerenter", () => preview(spot));
    b.addEventListener("focus", () => preview(spot));
    spotList.appendChild(b);
  }
}

let previewing = null;
async function preview(spot) {
  if (previewing === spot && state.game?.demo) return;
  previewing = spot;
  try {
    await loadBathymetry(spot.id);
  } catch { previewing = null; return; }
  if (previewing !== spot || state.screen !== "home") return;
  useBathymetry(spot.id);
  const d = spot.demo;
  const wave = spot.forecast(d.period, d.dir, d.size).setWave();
  state.game = new SurfGame(wave, { demo: true, scene: spot.scene });
}

let picking = null;
async function pickSpot(spot) {
  picking = spot;
  try {
    await loadBathymetry(spot.id);
  } catch {
    $("load-error").hidden = false;
    return;
  }
  if (picking !== spot || state.screen !== "home") return;
  if (spot !== state.spot || !state.swell) {
    state.spot = spot;
    state.swell = startSwell(spot);
    unlock();
  }
  store.set("bwr-spot", spot.id);
  show("swell");
}

// Sliders start at their minimum: finding the right swell is the game
const startSwell = (spot) => ({ period: spot.swell.period[0], dir: spot.swell.dir[0], size: spot.swell.size[0] });

const map = new SwellMap($("map"));
map.onDirection = (dir) => { state.swell.dir = dir; syncSliders(); };
const sliders = { period: $("period"), dir: $("dir"), size: $("size") };

function setupSpot(spot) {
  map.setSpot(spot);
  map.swell = state.swell;
  for (const [key, el] of Object.entries(sliders)) {
    const [min, max, step] = spot.swell[key];
    Object.assign(el, { min, max, step });
  }
  $("s-name").textContent = spot.name;
  $("s-region").textContent = spot.region;
  $("l-with").textContent = `With the ${spot.feature}`;
  $("l-without").textContent = `Without the ${spot.feature}`;
}

function syncSliders() {
  const s = state.swell;
  sliders.period.value = s.period;
  sliders.dir.value = s.dir;
  sliders.size.value = s.size;
  updateLabels();
}

const deg = (d) => ((d % 360) + 360) % 360;

function updateLabels() {
  const s = state.swell;
  $("v-period").textContent = `${s.period} s`;
  $("v-dir").textContent = `${compass(s.dir)} (${deg(s.dir)} deg)`;
  $("v-size").textContent = `${s.size} m`;
  for (const el of Object.values(sliders)) {
    const t = (el.value - el.min) / (el.max - el.min);
    el.style.setProperty("--fill", `${t * 100}%`);
  }
}

for (const [key, el] of Object.entries(sliders)) {
  el.addEventListener("input", () => {
    state.swell[key] = Number(el.value);
    updateLabels();
  });
}

async function enterSwell() {
  const spot = state.spot;
  await loadBathymetry(spot.id);
  if (state.spot !== spot || state.screen !== "swell") return;
  useBathymetry(spot.id);
  if (!state.swell) state.swell = startSwell(spot);
  setupSpot(spot);
  syncSliders();
  setSwellMode(state.locked);
  if (state.locked) fillReveal(false);
  requestAnimationFrame(() => map.resize());
}

function setSwellMode(revealed) {
  $("pick").hidden = revealed;
  $("reveal").hidden = !revealed;
  $("swell").classList.toggle("picking", !revealed);
  map.interactive = !revealed;
  map.setForecast(revealed ? state.fc : null);
}

function lockIn() {
  if (state.locked) return;
  const s = state.swell;
  useBathymetry(state.spot.id);
  state.fc = state.spot.forecast(s.period, s.dir, s.size);
  state.locked = true;
  setSwellMode(true);
  fillReveal(true);
}

function unlock() {
  state.locked = false;
  state.fc = null;
}

function fillReveal(animate) {
  const s = state.swell, fc = state.fc;
  const big = fc.setWave(), plain = fc.setWave(false);
  const top = Math.max(state.spot.barTop ?? 25, big.height, plain.height);
  $("picked").textContent = `${s.period} s waves from the ${compass(s.dir)}, ${s.size} m high in deep water`;
  $("r-with").textContent = `${big.height.toFixed(0)} m`;
  $("r-plain").textContent = `${plain.height.toFixed(0)} m`;
  const bars = () => {
    $("b-with").style.width = `${(big.height / top) * 100}%`;
    $("b-plain").style.width = `${(plain.height / top) * 100}%`;
  };
  if (animate) {
    $("b-with").style.width = $("b-plain").style.width = "0%";
    requestAnimationFrame(() => requestAnimationFrame(bars));
    countUp($("r-height"), big.height, 1100);
  } else {
    bars();
    $("r-height").textContent = big.height.toFixed(0);
  }
  $("r-explain").textContent = state.spot.explain(fc);
  $("surf-it").textContent = big.height < 1 ? "Too small to surf, pick again" : "Surf it";
}

function countUp(el, target, ms) {
  const t0 = performance.now();
  const step = (now) => {
    const t = Math.min((now - t0) / ms, 1);
    el.textContent = (target * (1 - (1 - t) ** 3)).toFixed(0);
    if (t < 1) requestAnimationFrame(step);
  };
  el.textContent = "0";
  requestAnimationFrame(step);
}

$("lock-in").addEventListener("click", lockIn);
$("surf-it").addEventListener("click", surfIt);

function surfIt() {
  if (!state.fc) return;
  if (state.fc.setWave().height < 1) { unlock(); return enterSwell(); }
  if (!store.get("bwr-tutorial", false)) {
    tutorialThen = startSession;
    overlay("tutorial");
    return;
  }
  startSession();
}

let tutorialThen = null;
$("tutorial-go").addEventListener("click", () => {
  store.set("bwr-tutorial", true);
  overlay(null);
  const then = tutorialThen;
  tutorialThen = null;
  if (then) then();
});

function startSession() {
  overlay(null);
  state.session = { spot: state.spot, fc: state.fc, swell: { ...state.swell }, scores: [], posted: false };
  nextWave();
}

function nextWave() {
  const sess = state.session;
  overlay(null);
  if (sess.scores.length >= SET_SEQUENCE.length) return showFinal();
  const i = sess.scores.length;
  const wave = sess.fc.wave(SET_SEQUENCE[i] * sess.fc.h0);
  state.game = new SurfGame(wave, { index: i, scene: sess.spot.scene });
  state.endShown = false;
  state.paused = false;
  $("h-wave").textContent = WAVE_NAMES[i];
  $("h-info").textContent = `${wave.height.toFixed(1)} m · ${(wave.speed * 3.6).toFixed(0)} km/h`;
  show("surf");
}

function showWaveEnd() {
  const g = state.game, r = g.result, sess = state.session;
  sess.scores.push(r);
  const i = sess.scores.length - 1;
  $("we-kicker").textContent = WAVE_NAMES[i];
  $("we-title").textContent = r.completed ? "Clean ride" : "Wipeout";
  $("we-title").style.color = r.completed ? "var(--good)" : "var(--bad)";
  $("we-points").textContent = r.banked.toLocaleString();
  const list = $("we-tricks");
  list.innerHTML = "";
  const tricks = [...r.tricks].sort((a, b) => b[1] - a[1]).slice(0, 3);
  for (const [name, pts] of tricks) {
    const li = document.createElement("li");
    li.innerHTML = `<span></span><b></b>`;
    li.firstChild.textContent = name;
    li.lastChild.textContent = `+${pts}`;
    list.appendChild(li);
  }
  if (r.mult > 1) {
    const li = document.createElement("li");
    li.innerHTML = `<span>Wave size bonus</span><b>x${r.mult.toFixed(1)}</b>`;
    list.appendChild(li);
  }
  const kmh = (r.speed * 3.6).toFixed(0);
  const gain = sess.fc.featureGain;
  const facts = [
    r.speed > 9
      ? `This wave moved at ${kmh} km/h. Far too fast to paddle into, so you get towed in.`
      : `This wave moved at ${kmh} km/h. Breaking waves travel at about the square root of g times the depth.`,
    `Wave energy grows with height squared: this one packs ${(waveEnergy(r.height) / 1000).toFixed(0)} kJ in every square metre.`,
    gain >= 1.05
      ? `Set waves are about 1.8 times the average wave. The ${sess.spot.feature} made this swell ${gain.toFixed(1)}x bigger.`
      : "Set waves are about 1.8 times the average wave, so the last one of a set is the one to wait for.",
  ];
  $("we-fact").textContent = (r.completed ? "" : `${r.reason}. `) + facts[i];
  $("we-next").textContent = i === SET_SEQUENCE.length - 1 ? "See results" : "Next wave";
  overlay("wave-end");
}

$("we-next").addEventListener("click", nextWave);

const sessionTotal = (sess) => sess.scores.reduce((s, r) => s + r.banked, 0);

function showFinal() {
  const sess = state.session, spot = sess.spot;
  const total = sessionTotal(sess);
  const best = bestOf(spot);
  const isNew = total > best;
  if (isNew) store.set(`bwr-best-${spot.id}`, total);
  $("f-kicker").textContent = `Session over at ${spot.name}`;
  $("f-total").textContent = total.toLocaleString();
  $("f-record").textContent = isNew ? "New high score" : `High score ${best.toLocaleString()}`;
  $("f-record").classList.toggle("new", isNew);
  const box = $("f-waves");
  box.innerHTML = "";
  sess.scores.forEach((r, i) => {
    const d = document.createElement("div");
    d.className = "wave-col" + (r.completed ? "" : " wipe");
    d.innerHTML = `<span>${["Wave 1", "Wave 2", "Set wave"][i]}</span><b>${r.height.toFixed(0)} m</b><span>${r.banked.toLocaleString()} pts</span>`;
    box.appendChild(d);
  });
  $("f-fact").textContent = spot.finalFact(sess.fc);
  overlay("final");
  showLeaderboard(total);
}

const touchOnly = matchMedia("(pointer: coarse)").matches;
const nameInput = $("lb-name");
nameInput.value = store.get("bwr-name", "");

function showLeaderboard(total) {
  if (!lb.enabled()) return;
  const sess = state.session;
  $("f-lb").hidden = false;
  $("lb-form").hidden = !!sess.posted;
  if (sess.posted) return;
  $("lb-send").disabled = false;
  $("lb-send").textContent = "Post score";
  setStatus(`Post ${total.toLocaleString()} points to the ${sess.spot.name} leaderboard`);
  $("lb-list").innerHTML = "";
  sess.check = lb.fetchBoard({ spot: sess.spot.id, limit: 5 });
  sess.check
    .then((d) => { if (state.session === sess && !sess.posted) renderList($("lb-list"), d.top); })
    .catch((err) => {
      // an old backend would file this score under the wrong spot, so do not post to it
      if (err.outdated && state.session === sess) $("f-lb").hidden = true;
    });
  if (!touchOnly) nameInput.focus();
}

$("lb-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const sess = state.session;
  const name = nameInput.value.trim();
  if (!name) { nameInput.focus(); return setStatus("Type a name first", "bad"); }
  store.set("bwr-name", name);
  const total = sessionTotal(sess);
  $("lb-send").disabled = true;
  $("lb-send").textContent = "Posting...";
  setStatus("Saving your score");
  try {
    await sess.check?.catch((err) => { if (err.outdated) throw err; });
    const d = await lb.submitScore(sess.spot.id, name, total, sess.swell);
    sess.posted = true;
    $("lb-form").hidden = true;
    nameInput.blur();
    const better = d.best > total ? ` Your best here is ${d.best.toLocaleString()}.` : "";
    setStatus(`You are #${d.rank} of ${d.players} at ${sess.spot.name}.${better}`, d.rank === 1 ? "good" : "");
    renderList($("lb-list"), d.top, d.you, d.rank, d.best);
  } catch (err) {
    $("lb-send").disabled = false;
    $("lb-send").textContent = "Try again";
    setStatus(err.final ? err.message : "Could not reach the leaderboard. Check the connection and try again.", "bad");
  }
});

function setStatus(text, tone = "") {
  const el = $("lb-status");
  el.textContent = text;
  el.className = "lb-status" + (tone ? ` ${tone}` : "");
}

// top: [{ name, score }]; you/rank/best add the player's own row when it is not in the top
function renderList(list, top, you = null, rank = 0, best = 0, flash = null) {
  list.innerHTML = "";
  const row = (place, name, score, cls = "") => {
    const li = document.createElement("li");
    li.className = cls + (place <= 3 ? ` p${place}` : "");
    li.innerHTML = "<i></i><span></span><b></b>";
    li.children[0].textContent = place;
    li.children[1].textContent = name;
    li.children[2].textContent = score.toLocaleString();
    list.appendChild(li);
    return li;
  };
  if (!top.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No scores yet. Be the first.";
    list.appendChild(li);
    return;
  }
  const key = you && you.toLowerCase();
  top.forEach((r, i) => {
    const li = row(i + 1, r.name, r.score, r.name.toLowerCase() === key ? "you" : "");
    if (flash && flash(r)) li.classList.add("flash");
  });
  if (you && rank > top.length) row(rank, you, best, "you gap");
}

const params = new URLSearchParams(location.search);
const boardMode = params.has("board");

// Big screen: ?board shows every spot side by side, ?board=<spot id> one spot large
function startBoard() {
  show("board");
  const one = spotById(params.get("board"));
  const gameUrl = location.origin + location.pathname;
  $("bd-url").textContent = gameUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  $("bd-title").textContent = one ? one.name : "Big Wave Rider";
  $("board").classList.toggle("multi", !one);
  drawQr(gameUrl);
  if (!lb.enabled()) {
    $("bd-meta").textContent = "Leaderboard not set up yet: add the Google Sheet link in js/leaderboard.js";
    return;
  }
  const seen = new Map();
  const changed = (id) => {
    const prev = seen.get(id);
    return prev ? (r) => prev.get(r.name.toLowerCase()) !== r.score : null;
  };
  const remember = (id, top) => seen.set(id, new Map(top.map((r) => [r.name.toLowerCase(), r.score])));
  const surfers = (n) => (n === 1 ? "1 surfer" : `${n} surfers`);
  const poll = async () => {
    try {
      if (one) {
        const d = await lb.fetchBoard({ spot: one.id, limit: 16 });
        $("bd-meta").textContent = `${surfers(d.players)}, all time`;
        renderList($("bd-list"), d.top, null, 0, 0, changed(one.id));
        remember(one.id, d.top);
      } else {
        const d = await lb.fetchAllBoards({ limit: 5 });
        const total = Object.values(d.spots).reduce((s, b) => s + b.players, 0);
        $("bd-meta").textContent = `All-time best at every spot, ${surfers(total)}`;
        renderSpotBoards(d.spots, changed, remember);
      }
    } catch (err) {
      if (err.outdated) $("bd-meta").textContent = "Leaderboard script out of date: redeploy leaderboard/Code.gs";
      else if (!seen.size) $("bd-meta").textContent = "Cannot reach the leaderboard, retrying...";
    }
    setTimeout(poll, 5000);
  };
  poll();
}

function renderSpotBoards(boards, changed, remember) {
  const grid = $("bd-spots");
  grid.innerHTML = "";
  for (const spot of SPOTS) {
    const b = boards[spot.id] || { players: 0, top: [] };
    const col = document.createElement("section");
    col.className = "board-spot";
    col.innerHTML = "<h3></h3><ol class=\"lb-list\"></ol>";
    col.children[0].textContent = spot.name;
    renderList(col.children[1], b.top, null, 0, 0, changed(spot.id));
    remember(spot.id, b.top);
    grid.appendChild(col);
  }
}

function drawQr(url) {
  const s = document.createElement("script");
  s.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js";
  s.onload = () => {
    const qr = window.qrcode(0, "M");
    qr.addData(url);
    qr.make();
    $("bd-qr").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  };
  s.onerror = () => $("bd-qr").remove();
  document.head.appendChild(s);
}

const newSwell = () => { overlay(null); unlock(); show("swell"); };
$("f-again").addEventListener("click", startSession);
$("f-swell").addEventListener("click", newSwell);
$("f-spot").addEventListener("click", () => { overlay(null); unlock(); show("home"); });

function pause(on) {
  if (state.screen !== "surf" || !state.game || state.game.state === "over") return;
  state.paused = on;
  overlay(on ? "pause" : null);
}
$("pause-btn").addEventListener("click", () => pause(true));
$("p-resume").addEventListener("click", () => pause(false));
$("p-help").addEventListener("click", () => {
  tutorialThen = () => pause(true);
  overlay("tutorial");
});
$("p-quit").addEventListener("click", () => { state.paused = false; overlay(null); show("swell"); });

const KEYMAP = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
};

function moveSpotFocus(step) {
  const buttons = [...spotList.children];
  const at = buttons.indexOf(document.activeElement);
  const from = at >= 0 ? at : SPOTS.indexOf(state.spot) - step;
  buttons[(from + step + buttons.length) % buttons.length].focus();
}

window.addEventListener("keydown", (e) => {
  if (boardMode || e.target.matches?.("input[type=text], textarea")) return;
  const k = KEYMAP[e.code];
  const confirm = e.code === "Enter" || e.code === "NumpadEnter" || e.code === "Space";
  if (k && state.screen === "surf") { state.keys[k] = true; e.preventDefault(); }
  if (state.screen === "home" && !state.overlay && (k === "up" || k === "down")) {
    e.preventDefault();
    return moveSpotFocus(k === "down" ? 1 : -1);
  }
  if (confirm && !(state.screen === "home" && document.activeElement?.matches(".spot"))) e.preventDefault();
  if (e.repeat) return;

  if (state.overlay === "tutorial" && confirm) return $("tutorial-go").click();
  if (state.overlay === "wave-end" && confirm) return nextWave();
  if (state.overlay === "final") {
    if (confirm) return startSession();
    if (e.code === "Escape" || e.code === "KeyL") return newSwell();
    return;
  }
  if (state.overlay === "pause") {
    if (e.code === "Escape" || confirm || e.code === "KeyP") pause(false);
    return;
  }
  if (state.screen === "home" && confirm && !document.activeElement?.matches(".spot")) return pickSpot(state.spot);
  if (state.screen === "swell") {
    if (confirm) return state.locked ? surfIt() : lockIn();
    if (e.code === "Escape") return show("home");
  }
  if (state.screen === "surf") {
    if (e.code === "Space" && state.game.state === "tow") state.game.release();
    if (e.code === "Escape" || e.code === "KeyP") pause(true);
  }
});
window.addEventListener("keyup", (e) => {
  const k = KEYMAP[e.code];
  if (k) state.keys[k] = false;
});
window.addEventListener("blur", () => { for (const k in state.keys) state.keys[k] = false; });

if (matchMedia("(pointer: coarse)").matches || "ontouchstart" in window) document.body.classList.add("touch-on");
for (const b of document.querySelectorAll("#touch button")) {
  const key = b.dataset.key;
  const set = (on) => (e) => {
    e.preventDefault();
    state.keys[key] = on;
    b.classList.toggle("held", on);
    if (on && state.game?.state === "tow") state.game.release();
  };
  b.addEventListener("pointerdown", set(true));
  b.addEventListener("pointerup", set(false));
  b.addEventListener("pointercancel", set(false));
  b.addEventListener("pointerleave", set(false));
}
sea.addEventListener("pointerdown", () => {
  if (state.screen === "surf" && state.game?.state === "tow") state.game.release();
});

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  if (state.screen === "swell") {
    if (map.spot) {
      useBathymetry(map.spot.id);
      map.draw(dt);
    }
  } else if (state.game) {
    const g = state.game;
    if (!state.paused && !state.overlay) g.update(dt, state.keys);
    else if (g.demo || state.overlay === "wave-end" || state.overlay === "final") g.update(dt, state.keys);
    ctx.setTransform(view.dpr * view.scale, 0, 0, view.dpr * view.scale, 0, 0);
    g.draw(ctx, view.w, view.h);
    if (state.screen === "surf") updateHud(g);
  }
}

function updateHud(g) {
  const banked = state.session ? sessionTotal(state.session) : 0;
  const live = g.state !== "over" ? Math.round(g.points * g.mult) : state.endShown ? 0 : g.banked;
  $("h-score").textContent = (banked + live).toLocaleString();
  $("h-progress").style.width = `${Math.min(g.rideT / 25, 1) * 100}%`;
  if (g.state === "over" && !state.endShown && g.stateT > 0.7) {
    state.endShown = true;
    showWaveEnd();
  }
}

requestAnimationFrame(frame);
if (boardMode) startBoard();
else show("home");

window.gameStarted = true;
$("load-error").hidden = true;
