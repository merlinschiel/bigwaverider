// Leaderboard on a Google Sheet (leaderboard/README.md). Empty URL = no leaderboard.
export const LEADERBOARD_URL = "https://script.google.com/macros/s/AKfycbx0gTcYFvw6yHwizNeQWfmcQ-72m9g_CchS9jtIuVVK7P3CKwjKZNedoEXdvFG1W3AtEw/exec";

export const enabled = () => LEADERBOARD_URL !== "";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(params, body, tries = 3) {
  const url = new URL(LEADERBOARD_URL);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
  let lastError;
  for (let i = 0; i < tries; i++) {
    try {
      // text/plain avoids a CORS preflight, which Apps Script cannot answer
      const res = await fetch(url, body
        ? { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "text/plain;charset=utf-8" } }
        : { method: "GET", cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data.ok) throw Object.assign(new Error(data.error || "Failed"), { final: true });
      return data;
    } catch (err) {
      lastError = err;
      if (err.final) break;
      await wait(600 * (i + 1) + Math.random() * 600);
    }
  }
  throw lastError;
}

// A Code.gs deployment from before per-spot boards answers without these fields
const outdated = () => Object.assign(new Error("The leaderboard script needs to be redeployed"), { final: true, outdated: true });

// One spot, all time: { ok, spot, players, top: [{ name, score }] }
export async function fetchBoard({ spot, limit = 10 } = {}) {
  const d = await call({ spot, limit });
  if (!d.spot) throw outdated();
  return d;
}

// Every spot that has scores: { ok, spots: { id: { players, top } } }
export async function fetchAllBoards({ limit = 5 } = {}) {
  const d = await call({ spot: "all", limit });
  if (!d.spots) throw outdated();
  return d;
}

// Same as fetchBoard plus { rank, best, you }, ranked within that spot
export const submitScore = (spot, name, score, swell, limit = 5) =>
  call({}, { name, score, spot, swell: { period: swell.period, dir: ((swell.dir % 360) + 360) % 360, size: swell.size }, limit });
