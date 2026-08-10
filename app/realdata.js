// realdata.js — replace the stand-in city with REAL Chennai measurements.
//
// What it fetches, and from where (all free, no API key, no login):
//   ELEVATION  → Open-Elevation (SRTM-derived) — the terrain the flood model needs
//   BUILDINGS  → OpenStreetMap via Overpass — real built-up density per cell
//   GREEN      → OpenStreetMap via Overpass — real parks/forest/grass per cell
//
// Results are cached in localStorage, so you fetch once and the game is real
// from then on — including offline at the competition. You can also download
// the result as city_real.json and ship it with the project.
//
// Not fetched here: satellite land-surface temperature and population, which
// need a Google Earth Engine login. Run gee/01_heat_lst.js and
// gee/04_elevation_nasadem.js for those. Everything is structured so those
// two arrays drop into the same place.

const REAL = {
  KEY: "sc_realdata_v1",
  status: null,
  data: null
};

function realSay(msg, pct) {
  const el = document.getElementById("real-status");
  if (el) el.innerHTML = `${esc(msg)}${pct != null ? ` <b>${Math.round(pct)}%</b>` : ""}`;
  if (pct == null && typeof toast === "function") toast(msg);
}

// centre coordinate of every grid cell
function allCellCoords() {
  const list = [];
  for (let r = 0; r < CITY.rows; r++) for (let c = 0; c < CITY.cols; c++) {
    list.push({
      latitude:  B.n - (r + 0.5) / CITY.rows * (B.n - B.s),
      longitude: B.w + (c + 0.5) / CITY.cols * (B.e - B.w)
    });
  }
  return list;
}

// ---------- 1. real elevation ----------
async function fetchRealElevation() {
  const coords = allCellCoords();
  const elev = new Float32Array(coords.length);
  const BATCH = 400;                       // polite request size
  for (let i = 0; i < coords.length; i += BATCH) {
    const slice = coords.slice(i, i + BATCH);
    let ok = false;
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      try {
        const res = await fetch("https://api.open-elevation.com/api/v1/lookup", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ locations: slice })
        });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const j = await res.json();
        j.results.forEach((p, k) => { elev[i + k] = p.elevation; });
        ok = true;
      } catch (e) {
        if (attempt === 2) throw new Error("Elevation service unreachable: " + e.message);
        await new Promise(r => setTimeout(r, 1200));   // back off and retry
      }
    }
    realSay("Downloading real elevation from NASA SRTM…", 100 * (i + BATCH) / coords.length);
  }
  return elev;
}

// ---------- 2 & 3. real buildings and greenery from OpenStreetMap ----------
const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter"
];
async function overpass(query) {
  let lastErr;
  for (const url of OVERPASS) {
    try {
      const res = await fetch(url, { method: "POST", body: "data=" + encodeURIComponent(query),
        headers: { "Content-Type": "application/x-www-form-urlencoded" } });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return await res.json();
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

// Count OSM features per cell → density 0..1
function densityFromElements(elements) {
  const counts = new Float32Array(CITY.cols * CITY.rows);
  for (const el of elements) {
    const lat = el.lat != null ? el.lat : (el.center && el.center.lat);
    const lon = el.lon != null ? el.lon : (el.center && el.center.lon);
    if (lat == null || lon == null) continue;
    const x = (lon - B.w) / (B.e - B.w), y = (B.n - lat) / (B.n - B.s);
    if (x < 0 || x >= 1 || y < 0 || y >= 1) continue;
    counts[Math.floor(y * CITY.rows) * CITY.cols + Math.floor(x * CITY.cols)]++;
  }
  return counts;
}

async function fetchRealBuildings() {
  realSay("Asking OpenStreetMap for every building in Chennai…");
  const bbox = `${B.s},${B.w},${B.n},${B.e}`;
  const q = `[out:json][timeout:180];(way["building"](${bbox});relation["building"](${bbox}););out center ${20000};`;
  const j = await overpass(q);
  const counts = densityFromElements(j.elements || []);
  // normalise: the 95th-percentile cell counts as "fully built"
  const sorted = [...counts].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] || 1;
  const out = new Float32Array(counts.length);
  for (let i = 0; i < counts.length; i++) out[i] = Math.min(1, counts[i] / p95);
  return { builtup: out, sampled: (j.elements || []).length };
}

async function fetchRealGreen() {
  realSay("Asking OpenStreetMap for parks, trees and green cover…");
  const bbox = `${B.s},${B.w},${B.n},${B.e}`;
  const q = `[out:json][timeout:180];(
    way["leisure"~"park|garden"](${bbox});
    way["landuse"~"forest|grass|meadow|village_green|recreation_ground"](${bbox});
    way["natural"~"wood|scrub|tree_row"](${bbox});
    node["natural"="tree"](${bbox});
  );out center ${20000};`;
  const j = await overpass(q);
  const counts = densityFromElements(j.elements || []);
  const sorted = [...counts].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] || 1;
  const out = new Float32Array(counts.length);
  // real canopy in a dense Indian city: floor 2%, cap 55%
  for (let i = 0; i < counts.length; i++) out[i] = 0.02 + Math.min(0.53, (counts[i] / p95) * 0.53);
  return { canopy: out, sampled: (j.elements || []).length };
}

// ---------- run it all ----------
async function importRealChennai() {
  const btn = document.getElementById("real-btn");
  if (btn) btn.disabled = true;
  const report = { when: new Date().toISOString() };
  try {
    const elev = await fetchRealElevation();
    report.elevation = { min: Math.min(...elev), max: Math.max(...elev) };

    let builtup = null, canopy = null;
    try { const b = await fetchRealBuildings(); builtup = b.builtup; report.buildings = b.sampled; }
    catch (e) { report.buildings = "unavailable (" + e.message + ")"; }
    try { const g = await fetchRealGreen(); canopy = g.canopy; report.green = g.sampled; }
    catch (e) { report.green = "unavailable (" + e.message + ")"; }

    REAL.data = {
      elev: Array.from(elev),
      builtup: builtup ? Array.from(builtup) : null,
      canopy: canopy ? Array.from(canopy) : null,
      report
    };
    localStorage.setItem(REAL.KEY, JSON.stringify(REAL.data));
    applyRealData(REAL.data);
    realSay(`✅ Real Chennai loaded — elevation ${report.elevation.min}–${report.elevation.max} m`);
    if (typeof toast === "function") toast("🛰️ Real Chennai data is now live", "gold");
    if (typeof burstConfetti === "function") burstConfetti(80);
  } catch (e) {
    realSay("⚠️ " + e.message + " — the game keeps running on stand-in data.");
  }
  if (btn) btn.disabled = false;
  return report;
}

// swap the measurements into the live city, then recompute everything
function applyRealData(d) {
  if (!d) return false;
  d.elev.forEach((v, i) => { GRID.elev[i] = v; });
  if (d.builtup) d.builtup.forEach((v, i) => { GRID.builtup[i] = v; });
  if (d.canopy) d.canopy.forEach((v, i) => { GRID.canopy[i] = v; });
  // population follows real built-up density (WorldPop needs a GEE login)
  if (d.builtup) d.builtup.forEach((v, i) => { GRID.pop[i] = Math.round(v * 2600); });
  resetBaselines();
  render();
  markRealDataActive(true);
  return true;
}

// scores must be measured against the REAL city, not the stand-in one
function resetBaselines() {
  baselinePopHeat = null; baselineFloodBldg = null; baselineLSTArr = null;
  updateScores();
}

function markRealDataActive(on) {
  const b = document.getElementById("real-badge");
  if (b) { b.textContent = on ? "🛰️ REAL DATA" : "◻ stand-in data"; b.className = on ? "real-on" : ""; }
}

function downloadRealData() {
  if (!REAL.data) { realSay("Nothing to download yet — import first."); return; }
  const blob = new Blob([JSON.stringify(REAL.data)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "city_real.json";
  a.click();
}

document.getElementById("real-btn").addEventListener("click", importRealChennai);
document.getElementById("real-dl").addEventListener("click", downloadRealData);

// on boot: if we already fetched real data before, use it immediately
(function bootRealData() {
  try {
    const cached = localStorage.getItem(REAL.KEY);
    if (cached) { REAL.data = JSON.parse(cached); applyRealData(REAL.data); }
    else markRealDataActive(false);
  } catch (e) { markRealDataActive(false); }
})();
