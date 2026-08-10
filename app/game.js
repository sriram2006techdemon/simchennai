// game.js — the engine, now in 3D (MapLibre GL).
// The map tilts like a drone camera, buildings rise when you zoom in,
// and the heat/flood physics layer is draped over the real streets.
// Physics, scoring, AI and the PDF are untouched — only the "camera and paint"
// parts changed from the old flat (Leaflet) version.

// ---------- state ----------
const N = CITY.cols * CITY.rows;
const state = {
  mode: "past",
  year: 1991,
  floodOn: false,
  undone: false,
  layer: "heat",
  rainMM: PHYS.RAIN_2015_MM, // the "what if" storm size in Play mode
  tool: null,
  budget: PHYS.BUDGET,
  addedCanopy: new Float32Array(N),
  coolRoof: new Float32Array(N),
  drains: new Float32Array(N),
  lakeCool: new Float32Array(N),
  interceptShield: new Float32Array(N),
  lakeRestored: LAKES.map(() => false),
  moves: [] // for the proposal
};

const B = CITY.bounds;

// escape any text before it enters HTML (defence in depth — even our own data)
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

// TRUE cell geometry: grid cells are ~330 m × ~495 m ≈ 16 ha, NOT 100 m squares.
// All costs and labels must come from these numbers so they can never drift.
const CELL_KM_X = haversineKm(13.04, B.w, 13.04, B.e) / CITY.cols;
const CELL_KM_Y = haversineKm(B.s, 80.21, B.n, 80.21) / CITY.rows;
const CELL_AREA_HA = CELL_KM_X * CELL_KM_Y * 100; // ≈ 16.4 ha per cell

// PAST mode replays HISTORY: the 2015 flood must ignore Play-mode fixes.
// This frozen state has no planted trees and no restored lakes — only the
// "undo history" story beat passes through.
const HIST = {
  addedCanopy: new Float32Array(N), interceptShield: new Float32Array(N),
  lakeRestored: LAKES.map(() => false),
  get undone() { return state.undone; }
};

// ---------- the 3D map ----------
const map = new maplibregl.Map({
  container: "map",
  style: "https://tiles.openfreemap.org/styles/liberty", // free, no API key
  center: [80.21, 13.04],
  zoom: 10.6,
  pitch: 0,          // we fly in after load
  bearing: 0,
  maxPitch: 85,      // allow near-street-level camera for Walk Mode
  antialias: true
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-left");

// the physics picture: a tiny canvas (one pixel per city cell) that the
// 3D engine stretches over the ground and re-reads every frame
const cv = document.createElement("canvas");
cv.width = CITY.cols; cv.height = CITY.rows;
cv.style.display = "none";
document.body.appendChild(cv);
const ctx = cv.getContext("2d");

let mapReady = false;

// turn one lake into a circle polygon (48 corners ≈ smooth circle)
function circlePolygon(lat, lon, radiusM, n = 48) {
  const ring = [];
  const dLat = radiusM / 111320; // metres → degrees
  const dLon = radiusM / (111320 * Math.cos(lat * Math.PI / 180));
  for (let k = 0; k <= n; k++) {
    const a = (k / n) * Math.PI * 2;
    ring.push([lon + Math.cos(a) * dLon, lat + Math.sin(a) * dLat]);
  }
  return [ring];
}
function lakeFeatures(useYearAreas) {
  return {
    type: "FeatureCollection",
    features: LAKES.map((lk, i) => {
      // PAST mode shows history only (undo included); Play restorations must not repaint the past
      const restored = state.mode === "past" ? state.undone : (state.lakeRestored[i] || state.undone);
      const areaHa = useYearAreas && state.mode === "past" && !state.undone
        ? lakeAreaInYear(lk, state.year)
        : (restored ? lk.a1991 : lk.a2025);
      const r = Math.sqrt(areaHa * 10000 / Math.PI);
      return { type: "Feature",
        properties: { idx: i, restored: restored ? 1 : 0 },
        geometry: { type: "Polygon", coordinates: circlePolygon(lk.lat, lk.lon, r) } };
    })
  };
}
function ghostFeatures() { // the 1991 outlines — the memory of every lake
  return {
    type: "FeatureCollection",
    features: LAKES.map((lk, i) => {
      const r = Math.sqrt(lk.a1991 * 10000 / Math.PI);
      return { type: "Feature", properties: { idx: i },
        geometry: { type: "Polygon", coordinates: circlePolygon(lk.lat, lk.lon, r) } };
    })
  };
}

map.on("load", () => {
  // 1. the physics layer (heat / flood), draped over the ground
  map.addSource("phys", {
    type: "canvas", canvas: cv, animate: true,
    coordinates: [[B.w, B.n], [B.e, B.n], [B.e, B.s], [B.w, B.s]]
  });
  map.addLayer({ id: "phys-layer", type: "raster", source: "phys",
    paint: { "raster-opacity": 0.55 } });

  // 2. lakes: today's water (blue), restored (green), 1991 ghosts (dashed grey)
  map.addSource("lakes-now", { type: "geojson", data: lakeFeatures(true) });
  map.addSource("lakes-ghost", { type: "geojson", data: ghostFeatures() });
  map.addLayer({ id: "lakes-hit", type: "fill", source: "lakes-ghost",
    paint: { "fill-color": "#000", "fill-opacity": 0.03 } }); // invisible click target: the whole 1991 extent
  map.addLayer({ id: "lakes-fill", type: "fill", source: "lakes-now",
    paint: { "fill-color": ["case", ["==", ["get", "restored"], 1], "#2ea043", "#1f6feb"],
             "fill-opacity": 0.6 } });
  map.addLayer({ id: "lakes-ghost-line", type: "line", source: "lakes-ghost",
    paint: { "line-color": "#6b7280", "line-width": 1.6, "line-dasharray": [2, 2] } });

  // 3. real 3D buildings (from OpenStreetMap heights), if the style lacks them
  const style = map.getStyle();
  if (!style.layers.some(l => l.type === "fill-extrusion")) {
    const src = Object.keys(style.sources)[0];
    map.addLayer({ id: "b3d", type: "fill-extrusion", source: src,
      "source-layer": "building", minzoom: 13.5,
      paint: {
        "fill-extrusion-color": "#a8b0ba",
        "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8],
        "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
        "fill-extrusion-opacity": 0.8
      } });
  }

  // 4. heat towers: hot cells rise as glowing 3D columns (height = excess heat)
  map.addSource("heat3d", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({ id: "heat3d-layer", type: "fill-extrusion", source: "heat3d",
    paint: {
      "fill-extrusion-color": ["interpolate", ["linear"], ["get", "t"],
        31, "#ffd23f", 34, "#ff8c1a", 37, "#ff4d26", 40, "#b3001b"],
      "fill-extrusion-height": ["*", ["-", ["get", "t"], 30], 130], // 1°C excess = 130 m tower
      "fill-extrusion-opacity": 0.55
    } });

  // 5. clicks on lakes (restore / obituary)
  // Ghost circles overlap (Velachery sits inside Pallikaranai's 1991 ring!) —
  // always resolve the click to the NEAREST lake centre, never features[0]
  map.on("click", "lakes-hit", e => {
    if (!e.features || !e.features.length) return;
    let best = -1, bd = Infinity;
    for (const f of e.features) {
      const lk = LAKES[+f.properties.idx];
      const d = haversineKm(e.lngLat.lat, e.lngLat.lng, lk.lat, lk.lon);
      if (d < bd) { bd = d; best = +f.properties.idx; }
    }
    onLakeClick(best);
  });

  darkenBasemap();   // the map must live in the same night as the UI

  mapReady = true;
  render();

  // 6. the cinematic fly-in: from space down into a tilted drone view
  map.easeTo({ zoom: 11.4, pitch: 52, bearing: -12, duration: 3500 });
});

// Recolour the street map to a night palette so the data layers glow on top.
// (The free basemap ships light; we repaint it rather than pay for a dark one.)
function darkenBasemap() {
  const PALETTE = [
    [/^background/,                            "#070c16"],
    [/water|ocean|sea|river|lake/,             "#0a2740"],
    [/landcover|park|grass|wood|forest|green/, "#0d1c17"],
    [/motorway|trunk|primary/,                 "#2a3550"],
    [/secondary|tertiary/,                     "#212a41"],
    [/road|street|transportation|bridge|tunnel/, "#1a2236"],
    [/building/,                               "#141c2e"],
    [/landuse|residential|suburb|industrial/,   "#0b1120"]
  ];
  for (const layer of map.getStyle().layers) {
    const id = layer.id.toLowerCase();
    try {
      if (layer.type === "symbol") {                     // place labels
        map.setPaintProperty(layer.id, "text-color", "#8fa3c0");
        map.setPaintProperty(layer.id, "text-halo-color", "#050810");
        map.setPaintProperty(layer.id, "text-halo-width", 1.4);
        continue;
      }
      if (layer.type === "fill-extrusion") {             // 3D buildings
        map.setPaintProperty(layer.id, "fill-extrusion-color", "#182238");
        map.setPaintProperty(layer.id, "fill-extrusion-opacity", 0.92);
        continue;
      }
      const hit = PALETTE.find(([re]) => re.test(id));
      if (!hit) continue;
      if (layer.type === "background") map.setPaintProperty(layer.id, "background-color", hit[1]);
      else if (layer.type === "fill") map.setPaintProperty(layer.id, "fill-color", hit[1]);
      else if (layer.type === "line") map.setPaintProperty(layer.id, "line-color", hit[1]);
    } catch (e) { /* a layer that doesn't accept this paint prop — skip it */ }
  }
}

// Tower geometry never changes — only the temperature does. Build the 5,184
// polygons ONCE, then each frame just update numbers and reuse the objects.
// (Rebuilding them every frame cost ~49 ms; this costs ~2 ms.)
const TOWER_CACHE = (() => {
  const dLon = (B.e - B.w) / CITY.cols, dLat = (B.n - B.s) / CITY.rows;
  const feats = new Array(N);
  for (let i = 0; i < N; i++) {
    const r = Math.floor(i / CITY.cols), c = i % CITY.cols;
    const w = B.w + c * dLon, n = B.n - r * dLat;
    feats[i] = { type: "Feature", properties: { t: 0 },
      geometry: { type: "Polygon",
        coordinates: [[[w, n], [w + dLon, n], [w + dLon, n - dLat], [w, n - dLat], [w, n]]] } };
  }
  return feats;
})();
const TOWER_FC = { type: "FeatureCollection", features: [] };
function heatTowerFeatures() {
  const out = TOWER_FC.features;
  out.length = 0;
  for (let i = 0; i < N; i++) {
    const t = cellLST(i, state);
    if (t < 31.2) continue;              // only genuinely hot cells rise
    TOWER_CACHE[i].properties.t = t;
    out.push(TOWER_CACHE[i]);
  }
  return TOWER_FC;
}

// clicking anywhere = brush (trees / roofs)
map.on("click", e => handleMapClick(e.lngLat));

// 2D/3D toggle button (a drone-view switch)
const tiltBtn = document.createElement("button");
tiltBtn.id = "tilt-btn"; tiltBtn.textContent = "2D";
tiltBtn.title = "Toggle flat / drone view";
document.getElementById("map").appendChild(tiltBtn);
tiltBtn.addEventListener("click", () => {
  const flat = map.getPitch() > 5;
  map.easeTo({ pitch: flat ? 0 : 52, bearing: flat ? 0 : -12, duration: 900 });
  tiltBtn.textContent = flat ? "3D" : "2D";
});

// ---------- Walk Mode: stand on any street, camera orbits like a film shot ----------
const walk = { picking: false, active: false, prev: null, session: 0 };
const walkBtn = document.createElement("button");
walkBtn.id = "walk-btn"; walkBtn.textContent = "🚶";
walkBtn.title = "Walk Mode: click me, then click any street";
document.getElementById("map").appendChild(walkBtn);

function exitWalk() {
  walk.active = false; walk.picking = false;
  walkBtn.textContent = "🚶"; walkBtn.classList.remove("armed");
  map.getCanvas().style.cursor = "";
  if (walk.prev) map.easeTo({ ...walk.prev, duration: 1800 });
}
function startWalk(lngLat) {
  walk.picking = false; walk.active = true;
  walkBtn.textContent = "✕"; walkBtn.classList.remove("armed");
  map.getCanvas().style.cursor = "";
  walk.prev = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
  map.easeTo({ center: lngLat, zoom: 17.4, pitch: 80, duration: 2600 });
  const mySession = ++walk.session;           // kills any older orbit loop (no 2× spin)
  const orbit = () => {                       // slow cinematic circle
    if (!walk.active || walk.session !== mySession) return;
    if (!map.isMoving()) map.setBearing(map.getBearing() + 0.06);
    requestAnimationFrame(orbit);
  };
  setTimeout(orbit, 2700);
}
walkBtn.addEventListener("click", () => {
  if (walk.active) { exitWalk(); return; }
  walk.picking = !walk.picking;
  walkBtn.classList.toggle("armed", walk.picking);
  map.getCanvas().style.cursor = walk.picking ? "crosshair" : "";
});

// rain that falls on the screen during the flood replay
const rainCv = document.createElement("canvas");
rainCv.id = "rain-canvas";
document.getElementById("map").appendChild(rainCv);
const rainCtx = rainCv.getContext("2d");
const drops = Array.from({ length: 220 }, () => ({
  x: Math.random(), y: Math.random(), s: 0.5 + Math.random() }));
// resize the buffer ONLY when the window changes — never every frame
function sizeRain() { rainCv.width = rainCv.offsetWidth; rainCv.height = rainCv.offsetHeight; }
window.addEventListener("resize", sizeRain);
let rainWasOn = false;
function rainLoop() {
  if (state.floodOn) {
    if (!rainWasOn) { sizeRain(); rainWasOn = true; }
    const w = rainCv.width, h = rainCv.height;
    rainCtx.clearRect(0, 0, w, h);
    rainCtx.strokeStyle = "rgba(140,180,255,0.45)"; rainCtx.lineWidth = 1;
    for (const d of drops) {
      d.y += 0.02 * d.s; if (d.y > 1) { d.y = -0.02; d.x = Math.random(); }
      const x = d.x * w, y = d.y * h;
      rainCtx.beginPath(); rainCtx.moveTo(x, y); rainCtx.lineTo(x - 3, y + 14 * d.s); rainCtx.stroke();
    }
  } else if (rainWasOn) { // one final wipe when the rain stops, then idle cheaply
    rainCtx.clearRect(0, 0, rainCv.width, rainCv.height);
    rainWasOn = false;
  }
  requestAnimationFrame(rainLoop);
}
sizeRain();
rainLoop();

function lakeAreaInYear(lk, year) {
  const t = Math.min(1, Math.max(0, (year - 1991) / (2025 - 1991)));
  return lk.a1991 + (lk.a2025 - lk.a1991) * (t * t * (3 - 2 * t)); // smoothstep decline
}
function redrawLakes() {
  if (!mapReady) return;
  map.getSource("lakes-now").setData(lakeFeatures(true));
}

// ---------- rendering the physics layers ----------
function heatColor(t) { // 28..40 °C → blue..red
  const x = Math.max(0, Math.min(1, (t - 28) / 12));
  return [Math.round(255 * x), Math.round(120 * (1 - x) + 60), Math.round(255 * (1 - x)), 200];
}
function render() {
  const img = ctx.createImageData(CITY.cols, CITY.rows);
  const rain = state.floodOn ? PHYS.RAIN_2015_MM : 0;
  for (let i = 0; i < N; i++) {
    let rgba;
    if (state.mode === "past") {
      if (state.floodOn) {
        const f = cellFlood(i, rain, HIST); // history replay: Play-mode fixes must not leak in
        rgba = f > 0.25 ? [30, 100, 255, Math.min(230, f * 300)] : [0, 0, 0, 0];
      } else rgba = [0, 0, 0, 0];
    } else if (state.layer === "heat") {
      rgba = heatColor(cellLST(i, state));
    } else {
      const f = cellFlood(i, state.rainMM, state); // Play mode: the "what if" storm
      rgba = f > 0.25 ? [30, 100, 255, Math.min(230, f * 300)] : [0, 0, 0, 0];
    }
    img.data.set(rgba, i * 4);
  }
  ctx.putImageData(img, 0, 0);
  redrawLakes();
  if (mapReady) {
    const cb = document.getElementById("towers-cb");
    // towers belong to Play mode only — never over the historical replay
    map.getSource("heat3d").setData(state.mode === "play" && cb && cb.checked
      ? heatTowerFeatures()
      : { type: "FeatureCollection", features: [] });
  }
  updateScores();
}
document.getElementById("towers-cb").addEventListener("change", render);

// ---------- past mode ----------
const yearSlider = document.getElementById("year-slider");
yearSlider.addEventListener("input", () => {
  state.year = +yearSlider.value; state.undone = false;
  state.floodOn = false; // scrubbing time ends the flood replay — no "1991 with a 2015 flood"
  document.getElementById("flood-verdict").textContent = "";
  document.getElementById("undo-btn").disabled = true;
  document.getElementById("year-label").textContent = state.year;
  renderLedger(); render();
});

// Colour each lake by how much of it is left: green = healthy, red = nearly gone.
// A shrinking bar behind the row makes the loss visible without reading numbers.
function lakeHealthColor(fracLeft) {
  if (fracLeft > 0.75) return "#34d17a";   // healthy
  if (fracLeft > 0.50) return "#a3d977";   // slipping
  if (fracLeft > 0.30) return "#ffcb47";   // in trouble
  if (fracLeft > 0.15) return "#ff9f43";   // critical
  return "#ff5c5c";                        // all but erased
}

function renderLedger() {
  const el = document.getElementById("ledger");
  let lost = 0;
  el.innerHTML = LAKES.map(lk => {
    const now = lakeAreaInYear(lk, state.year);
    lost += lk.a1991 - now;
    const pct = Math.round(100 * (now - lk.a1991) / lk.a1991);
    const left = now / lk.a1991;                     // 1 = untouched, 0 = gone
    const col = lakeHealthColor(left);
    return `<div class="row lk" style="--lk:${col}; --left:${(left * 100).toFixed(1)}%">
      <span class="lk-bar"></span>
      <span class="lk-name">${lk.name}</span>
      <span class="lk-val" style="color:${col}">${Math.round(now).toLocaleString()} ha
        <b>${pct === 0 ? "—" : pct + "%"}</b></span>
    </div>`;
  }).join("");
  const litres = lost * 10000 * PHYS.LAKE_DEPTH_M * 1000; // ha→m²×depth→L
  document.getElementById("ledger-total").textContent =
    `LOST: ${Math.round(lost).toLocaleString()} ha  =  ${(litres / 1e9).toFixed(1)} billion litres of storage`;
}

document.getElementById("flood-btn").addEventListener("click", () => {
  state.floodOn = true; state.year = 2015; yearSlider.value = 2015;
  state.undone = false; // replaying always shows the REAL disaster first
  document.getElementById("year-label").textContent = "2015";
  document.getElementById("undo-btn").disabled = false;
  renderLedger(); render();
  map.easeTo({ pitch: 58, bearing: 10, zoom: 11.6, duration: 2000 }); // storm-chase camera
  document.getElementById("flood-verdict").textContent =
    "494 mm in 24 hours. The blue is where water pools — look how it hugs the grey ghost circles. The flood went back to where the lakes used to be.";
});
document.getElementById("undo-btn").addEventListener("click", () => {
  state.undone = true; render();
  const saved = LAKES.reduce((s, lk) => s + (lk.a1991 - lk.a2025), 0) * 10000 * PHYS.LAKE_DEPTH_M;
  document.getElementById("flood-verdict").textContent =
    `History undone: with 1991 lakes restored, ${(saved / 1e6).toFixed(0)} million m³ of storage returns and the flood visibly shrinks. Same rain. Different city.`;
});

// ---------- play mode ----------
document.querySelectorAll(".tool").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tool").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.tool = btn.dataset.tool;
  });
});
document.querySelectorAll("input[name=layer]").forEach(rb =>
  rb.addEventListener("change", () => { state.layer = rb.value; render(); }));

// storm slider: changes the picture, NOT the score (score stays pegged to the real 2015 storm)
document.getElementById("rain-slider").addEventListener("input", e => {
  state.rainMM = +e.target.value;
  document.getElementById("rain-label").textContent = state.rainMM;
  if (state.layer !== "flood") { // seeing rain needs the flood layer — switch to it
    state.layer = "flood";
    document.querySelector("input[name=layer][value=flood]").checked = true;
  }
  render();
});

// start over: simplest bug-free reset is a fresh page load
document.getElementById("reset-btn").addEventListener("click", () => location.reload());

function cellAt(latlng) {
  const x = (latlng.lng - B.w) / (B.e - B.w), y = (B.n - latlng.lat) / (B.n - B.s);
  if (x < 0 || x >= 1 || y < 0 || y >= 1) return -1;
  return Math.floor(y * CITY.rows) * CITY.cols + Math.floor(x * CITY.cols);
}

function handleMapClick(lngLat) {
  if (walk.picking) { startWalk(lngLat); return; } // this click chooses where to stand
  if (walk.active) return;                         // sightseeing, not painting
  if (state.mode !== "play" || !state.tool || state.tool === "lake") return;
  const i = cellAt(lngLat);
  if (i < 0) return;
  // brush a 3×3 patch (true area ≈ 1.5 km² — costs derive from real geometry)
  const cells = [];
  const r0 = Math.floor(i / CITY.cols), c0 = i % CITY.cols;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const r = r0 + dr, c = c0 + dc;
    if (r >= 0 && r < CITY.rows && c >= 0 && c < CITY.cols) cells.push(r * CITY.cols + c);
  }
  const patchKm2 = (cells.length * CELL_AREA_HA / 100).toFixed(1);
  if (state.tool === "trees") {
    const plantedHa = cells.length * CELL_AREA_HA * 0.10; // +10 pp canopy over the patch
    const cost = plantedHa * PHYS.COST_TREES_PER_HA;
    if (!spend(cost, `🌳 Trees planted (+10% canopy, ~${Math.round(plantedHa)} ha)`)) return;
    cells.forEach(j => state.addedCanopy[j] = Math.min(0.6, state.addedCanopy[j] + 0.10));
  } else if (state.tool === "roofs") {
    const treatedCellEq = cells.length * 0.5;             // each click half-treats the patch
    const cost = treatedCellEq * PHYS.COST_ROOF_PER_CELL;
    if (!spend(cost, `🏠 Cool roofs painted (~${patchKm2} km² patch)`)) return;
    cells.forEach(j => state.coolRoof[j] = Math.min(1, state.coolRoof[j] + 0.5));
  } else if (state.tool === "drains") {
    const cost = cells.length * PHYS.COST_DRAIN_PER_CELL;
    if (!spend(cost, `🕳 Storm drains fixed (~${patchKm2} km² of streets)`)) return;
    cells.forEach(j => state.drains[j] = Math.min(1, state.drains[j] + 0.5));
  }
  render();
}

function onLakeClick(idx) {
  if (walk.picking || walk.active) return; // Walk Mode owns the clicks
  if (state.mode === "play" && (state.tool === "trees" || state.tool === "roofs")) return; // brushing over a lake — let the brush work
  if (state.mode !== "play" || state.tool !== "lake" || state.lakeRestored[idx]) {
    showObituary(idx); // not restoring → tell this lake's story
    return;
  }
  const lk = LAKES[idx];
  const ha = lk.a1991 - lk.a2025;
  const cost = ha * PHYS.COST_LAKE_PER_HA;
  if (!spend(cost, `💧 ${lk.name} restored (+${Math.round(ha)} ha, ${(ha * 10000 * PHYS.LAKE_DEPTH_M / 1e6).toFixed(1)} M m³ storage)`)) return;
  state.lakeRestored[idx] = true;
  applyLakeEffects(idx);
  render();
}

// The obituary card: every dead lake gets a life story with numbers.
function showObituary(idx) {
  const lk = LAKES[idx];
  const lostHa = lk.a1991 - lk.a2025;
  const pct = Math.round(100 * lostHa / lk.a1991);
  const litres = lostHa * 10000 * PHYS.LAKE_DEPTH_M * 1000;
  const restored = state.lakeRestored[idx] || state.undone;
  const html = `<div class="obit">
    <h4>${lk.name}</h4>
    <div class="born">Alive in 1991: ${lk.a1991.toLocaleString()} ha of water</div>
    <div class="died">By 2025: ${lk.a2025.toLocaleString()} ha — ${pct}% erased</div>
    <div>Cause of death: <b>${lk.diedFor}</b></div>
    <div>The city lost <b>${(litres / 1e9).toFixed(1)} billion litres</b> of free flood storage here.</div>
    ${restored ? "<div class='born'><b>✔ Restored in your plan.</b></div>"
               : "<div>In PLAY mode, pick 💧 Restore a lake — then click me.</div>"}
  </div>`;
  new maplibregl.Popup({ maxWidth: "260px" })
    .setLngLat([lk.lon, lk.lat]).setHTML(html).addTo(map);
}

function applyLakeEffects(idx) {
  const lk = LAKES[idx];
  for (let r = 0; r < CITY.rows; r++) for (let c = 0; c < CITY.cols; c++) {
    const i = r * CITY.cols + c;
    const lat = B.n - (r + 0.5) / CITY.rows * (B.n - B.s);
    const lon = B.w + (c + 0.5) / CITY.cols * (B.e - B.w);
    const d = haversineKm(lat, lon, lk.lat, lk.lon);
    if (d < PHYS.LAKE_COOL_RADIUS_KM) state.lakeCool[i] = Math.min(1, state.lakeCool[i] + (1 - d / PHYS.LAKE_COOL_RADIUS_KM));
    const rKm = Math.sqrt(lk.a1991 / 100 / Math.PI);
    if (d < rKm * 2.2) state.interceptShield[i] = Math.min(0.6, state.interceptShield[i] + 0.35 * (1 - d / (rKm * 2.2)));
  }
}

function spend(cost, label) {
  if (cost > state.budget) { log(`❌ Not enough budget (needs ₹${(cost / 1e7).toFixed(2)} cr)`, true); return false; }
  state.budget -= cost;
  state.moves.push({ label, cost });
  document.getElementById("budget").textContent = `₹${(state.budget / 1e7).toFixed(1)} cr`;
  log(`✔ ${label} — ₹${(cost / 1e7).toFixed(2)} cr`);
  return true;
}
function log(msg, isError) {
  const el = document.getElementById("play-log");
  const div = document.createElement("div");            // textContent = injection-proof
  div.className = "entry" + (isError ? " err" : "");    // red for failures, green for wins
  div.textContent = msg;
  el.prepend(div);
}

// ---------- scoring ----------
let baselinePopHeat = null, baselineFloodBldg = null, baselineLSTArr = null;
function popWeightedLST() {
  let s = 0, p = 0;
  for (let i = 0; i < N; i++) { s += cellLST(i, state) * GRID.pop[i]; p += GRID.pop[i]; }
  return s / p;
}
// people who now live somewhere at least 0.3°C cooler than before the game
function peopleCooled() {
  let n = 0;
  for (let i = 0; i < N; i++)
    if (baselineLSTArr[i] - cellLST(i, state) >= 0.3) n += GRID.pop[i];
  return n;
}
function floodedBuildings() {
  let n = 0;
  for (let i = 0; i < N; i++)
    if (cellFlood(i, PHYS.RAIN_2015_MM, state) > 0.25) n += Math.round(GRID.builtup[i] * 120);
  return n;
}
function updateScores() {
  if (baselinePopHeat === null) {
    baselinePopHeat = popWeightedLST();
    baselineFloodBldg = floodedBuildings();
    baselineLSTArr = new Float32Array(N);
    for (let i = 0; i < N; i++) baselineLSTArr[i] = cellLST(i, state);
  }
  const cooled = peopleCooled();
  const dry = baselineFloodBldg - floodedBuildings();
  document.getElementById("cool-val").textContent = `${cooled.toLocaleString()} ppl`;
  document.getElementById("dry-val").textContent = `${dry.toLocaleString()} bldgs`;
  document.getElementById("cool-bar").style.width = Math.min(100, cooled / 500000 * 100) + "%";
  document.getElementById("dry-bar").style.width = Math.min(100, dry / (baselineFloodBldg * 0.3) * 100) + "%";
  // City score = impact × thrift. Spending less keeps the multiplier high.
  const frugality = 1 + 0.5 * (state.budget / PHYS.BUDGET);
  const score = Math.round((cooled / 100 + dry * 2) * frugality);
  document.getElementById("score-val").textContent = score.toLocaleString();
  document.getElementById("score-bar").style.width = Math.min(100, score / 12000 * 100) + "%";
  return { cooled, dry, score, frugality };
}

// ---------- future mode / proposal ----------
// A small picture of the plan for the PDF: the physics layer + every lake,
// green if restored. (Basemap tiles can't be copied for copyright/CORS reasons.)
function miniMapDataURL() {
  const S = 360, mini = document.createElement("canvas");
  mini.width = S; mini.height = S;
  const g = mini.getContext("2d");
  g.fillStyle = "#101418"; g.fillRect(0, 0, S, S);
  g.imageSmoothingEnabled = false;
  g.globalAlpha = 0.85; g.drawImage(cv, 0, 0, S, S); g.globalAlpha = 1;
  // the map box is taller (≈36 km) than it is wide (≈24 km): use separate
  // scales per axis and draw ellipses, or lakes print ~1.5× too fat N-S
  const pxPerKmX = S / haversineKm(13.04, B.w, 13.04, B.e);
  const pxPerKmY = S / haversineKm(B.s, 80.21, B.n, 80.21);
  LAKES.forEach((lk, i) => {
    const x = (lk.lon - B.w) / (B.e - B.w) * S;
    const y = (B.n - lk.lat) / (B.n - B.s) * S;
    const restored = state.lakeRestored[i];
    const areaHa = restored ? lk.a1991 : lk.a2025;
    const rKm = Math.sqrt(areaHa / 100 / Math.PI);
    g.beginPath(); g.ellipse(x, y, Math.max(3, rKm * pxPerKmX), Math.max(3, rKm * pxPerKmY), 0, 0, 7);
    g.fillStyle = restored ? "rgba(46,160,67,0.8)" : "rgba(31,111,235,0.7)";
    g.fill();
    g.strokeStyle = "#c9d1d9"; g.setLineDash(restored ? [] : [3, 3]);
    g.lineWidth = 1; g.stroke(); g.setLineDash([]);
  });
  return mini.toDataURL();
}

function buildProposal() {
  const dT = (baselinePopHeat - popWeightedLST()).toFixed(2);
  const dry = (baselineFloodBldg - floodedBuildings()).toLocaleString();
  const spent = ((PHYS.BUDGET - state.budget) / 1e7).toFixed(2);
  const rows = state.moves.map(m => `<tr><td>${esc(m.label)}</td><td>₹${(m.cost / 1e7).toFixed(2)} cr</td></tr>`).join("")
    || `<tr><td colspan="2">No moves yet — go to PLAY mode first.</td></tr>`;
  const who = esc(document.getElementById("p-name").value || "a resident");
  const ward = esc(document.getElementById("p-ward").value || "___");
  const today = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const s = updateScores();
  const html = `
    <h1>Ward Climate Investment Proposal — Chennai</h1>
    <p><i>Prepared by <b>${who}</b>, Ward ${ward} · ${today} · using open NASA/ESA satellite data via SimChennai.</i></p>
    <h2>To: The Councillor, Ward ${ward}, Greater Chennai Corporation</h2>
    <img class="minimap" src="${miniMapDataURL()}" alt="Plan map" width="220">
    <h2>Proposed interventions</h2>
    <table><tr><th>Intervention</th><th>Cost</th></tr>${rows}
    <tr><th>Total</th><th>₹${spent} cr</th></tr></table>
    <h2>Modelled outcomes</h2>
    <table>
      <tr><td>Residents moved to measurably cooler streets (≥0.3°C)</td><td>${peopleCooled().toLocaleString()}</td></tr>
      <tr><td>City-wide population-weighted cooling</td><td>−${dT} °C</td></tr>
      <tr><td>Buildings removed from 2015-scale flood extent</td><td>${dry}</td></tr>
      <tr><td>SimChennai City Score (impact × thrift ×${s.frugality.toFixed(2)})</td><td><b>${s.score.toLocaleString()}</b></td></tr>
      ${typeof newsSolvedSummary === "function" ? `<tr><td>Documented city problems addressed</td><td>${esc(newsSolvedSummary().split(":")[0])}</td></tr>` : ""}
    </table>
    <div class="cite">Model coefficients: tree canopy cooling −0.4°C per +10 pp (Ziter et al., PNAS 2019);
    cool-roof cooling −1.5°C at full treatment (Akbari, Menon &amp; Rosenfeld 2009);
    lake storage = area × 1.5 m; flood scenario = 494 mm/24 h (IMD, Tambaram, 1 Dec 2015);
    elevation NASADEM (NASA); lake history JRC Global Surface Water (ESA/EC).
    Screening-level model for options ranking, not engineering design.</div>`;
  document.getElementById("proposal").innerHTML = html;
  document.getElementById("plan-preview").innerHTML = html;
}
document.getElementById("print-btn").addEventListener("click", () => { buildProposal(); window.print(); });
// typing your name/ward updates the proposal preview instantly.
// Late-bound arrow (NOT a direct reference): ai.js wraps buildProposal with the
// Tamil section later, and a direct reference would freeze the English-only version.
["p-name", "p-ward"].forEach(id =>
  document.getElementById(id).addEventListener("input", () => buildProposal()));
// Ctrl+P from any mode must never print a blank page
window.addEventListener("beforeprint", () => buildProposal());

// ---------- mode switching (with camera moves) ----------
const CAMERAS = {
  past: { pitch: 35, bearing: 0, zoom: 11.2 },
  play: { pitch: 52, bearing: -12, zoom: 11.6 },
  xray: { pitch: 30, bearing: 0, zoom: 11.1 },
  news: { pitch: 25, bearing: 0, zoom: 10.9 },
  action: { pitch: 25, bearing: 0, zoom: 10.8 },
  life: { pitch: 35, bearing: 0, zoom: 11.0 },
  future: { pitch: 20, bearing: 0, zoom: 11.0 }
};
document.querySelectorAll(".mode-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".mode-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.mode = btn.dataset.mode;
    state.floodOn = false;
    state.undone = false; // "undo history" is a Past-mode story beat, not a free game move
    document.getElementById("flood-verdict").textContent = ""; // no stale story text
    document.getElementById("undo-btn").disabled = true;       // undo only right after a replay
    document.querySelectorAll(".panel").forEach(p => p.classList.add("hidden"));
    document.getElementById("panel-" + state.mode).classList.remove("hidden");
    if (state.mode === "future") buildProposal();
    if (state.mode === "xray" && typeof buildXray === "function") buildXray();
    if (state.mode === "news" && typeof buildNews === "function") buildNews();
    if (state.mode === "action" && typeof buildActionPlan === "function") buildActionPlan();
    if (typeof buildLifelines === "function" && state.mode === "life") buildLifelines();
    if (typeof showLifelinesOnMap === "function") showLifelinesOnMap();
    map.easeTo({ ...CAMERAS[state.mode], duration: 1600 });
    render();
  });
});

// ---------- boot ----------
renderLedger();
render();

// the boot splash: narrate the real startup, then reveal the city
(function bootSequence() {
  const el = document.getElementById("boot");
  const logEl = document.getElementById("boot-log");
  if (!el) return;
  const lines = [
    "establishing satellite link…",
    "loading NASA elevation model…",
    "reading 30 years of lake history…",
    "rendering Chennai in 3D…"
  ];
  let i = 0;
  const tick = setInterval(() => {
    i++;
    if (logEl && i < lines.length) logEl.textContent = lines[i];
  }, 620);
  const finish = () => {
    clearInterval(tick);
    if (logEl) logEl.textContent = "ready.";
    setTimeout(() => el.classList.add("gone"), 380);
  };
  // hide as soon as the map is genuinely ready (or after 6 s, whatever comes first)
  if (map.loaded()) setTimeout(finish, 1500);
  else map.once("idle", () => setTimeout(finish, 400));
  setTimeout(finish, 6000);
})();
