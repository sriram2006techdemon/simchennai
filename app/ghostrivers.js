// ghostrivers.js — THE RIVERS STILL UNDER CHENNAI.
//
// The idea: before the city existed, rain that fell here ran downhill along
// paths carved over thousands of years. Those paths did not disappear when
// Chennai was built — the land is still the same shape. The rivers are simply
// underneath the streets now. They become visible only when it rains hard
// enough, and we call that a flood.
//
// The method is standard hydrology, run on real NASA elevation:
//   1. D8 flow direction — from each cell, water goes to the lowest neighbour.
//   2. Flow accumulation — count how many cells drain through each cell.
//   3. Cells with a large upstream area ARE the natural stream channels.
// Every water engineer does this. What nobody has done is show it to a
// citizen, on their own street, with the buildings that sit on top of it.

const GHOST = {
  built: false,
  on: false,
  acc: null,        // how many cells drain through each cell
  dir: null,        // which neighbour each cell drains to
  order: null,      // cells sorted high → low
  streams: [],      // {i, acc, lat, lon} for real channel cells
  segments: [],     // drawable river lines
  stats: null
};

// the 8 neighbours: [dRow, dCol, distance]
const D8 = [
  [-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1],
  [-1, -1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [1, 1, 1.414]
];

// ---------- 1 + 2: where does the water go, and how much collects? ----------
function computeGhostRivers() {
  const rows = CITY.rows, cols = CITY.cols, n = rows * cols;
  const elev = GRID.elev;
  const dir = new Int8Array(n).fill(-1);
  const acc = new Float32Array(n).fill(1);   // every cell starts with its own rain

  // D8: each cell drains to its steepest downhill neighbour
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      let best = -1, bestSlope = 0;
      for (let k = 0; k < 8; k++) {
        const [dr, dc, dist] = D8[k];
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
        const j = rr * cols + cc;
        const slope = (elev[i] - elev[j]) / dist;
        if (slope > bestSlope) { bestSlope = slope; best = k; }
      }
      dir[i] = best;   // -1 means a pit or flat: water stops here
    }
  }

  // Accumulate downhill. Processing highest-first guarantees every cell's own
  // upstream water has already arrived before we pass it on.
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => elev[b] - elev[a]);
  for (const i of order) {
    const k = dir[i];
    if (k < 0) continue;
    const r = Math.floor(i / cols), c = i % cols;
    const j = (r + D8[k][0]) * cols + (c + D8[k][1]);
    acc[j] += acc[i];
  }

  GHOST.dir = dir; GHOST.acc = acc; GHOST.order = order;

  // 3: a cell is a natural channel when enough land drains through it.
  // 25 cells upstream ≈ 4 km² of catchment — a real stream, not a puddle.
  const THRESHOLD = 25;
  const streams = [];
  for (let i = 0; i < n; i++) if (acc[i] >= THRESHOLD) streams.push(i);
  GHOST.streams = streams;

  // build drawable lines: each stream cell → the cell it drains into
  const segs = [];
  for (const i of streams) {
    const k = dir[i];
    if (k < 0) continue;
    const r = Math.floor(i / cols), c = i % cols;
    const rr = r + D8[k][0], cc = c + D8[k][1];
    if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
    const j = rr * cols + cc;
    segs.push({
      a: cellCentre(i), b: cellCentre(j),
      acc: acc[i],
      // strength: how major a river is this? (log scale — rivers vary hugely)
      w: Math.min(1, Math.log10(acc[i]) / 3)
    });
  }
  GHOST.segments = segs;
  GHOST.built = true;
  GHOST.stats = ghostStats();
  return GHOST.stats;
}

function cellCentre(i) {
  const r = Math.floor(i / CITY.cols), c = i % CITY.cols;
  return [B.w + (c + 0.5) / CITY.cols * (B.e - B.w),
          B.n - (r + 0.5) / CITY.rows * (B.n - B.s)];
}

// ---------- what did we build on top of them? ----------
function ghostStats() {
  const cols = CITY.cols;
  let builtOnRiver = 0, buildingsOnRiver = 0, totalBuildings = 0;
  let riverLengthKm = 0, floodedRiverCells = 0, riverCells = GHOST.streams.length;

  // approximate cell size for length (cells are ~330 × ~495 m)
  const segKm = (CELL_KM_X + CELL_KM_Y) / 2;

  for (let i = 0; i < GRID.builtup.length; i++) totalBuildings += GRID.builtup[i];

  for (const i of GHOST.streams) {
    riverLengthKm += segKm;
    if (GRID.builtup[i] > 0.25) builtOnRiver++;
    buildingsOnRiver += GRID.builtup[i];
    // does the 2015-scale storm still flood this ghost channel?
    if (cellFlood(i, PHYS.RAIN_2015_MM, HIST) > 0.25) floodedRiverCells++;
  }

  // How much of the flood lands ON the old river network? This is the test:
  // if the flood is random, the overlap would be small. If the flood follows
  // the buried rivers, it will be large.
  let floodedCells = 0, floodedOnRiver = 0;
  const isStream = new Uint8Array(GRID.elev.length);
  GHOST.streams.forEach(i => isStream[i] = 1);
  for (let i = 0; i < GRID.elev.length; i++) {
    if (cellFlood(i, PHYS.RAIN_2015_MM, HIST) > 0.25) {
      floodedCells++;
      if (isStream[i]) floodedOnRiver++;
    }
  }

  return {
    riverCells,
    riverLengthKm: Math.round(riverLengthKm),
    builtOnRiver,
    builtOnRiverPct: Math.round(100 * builtOnRiver / (riverCells || 1)),
    buildingShareOnRiver: Math.round(100 * buildingsOnRiver / (totalBuildings || 1)),
    floodedRiverPct: Math.round(100 * floodedRiverCells / (riverCells || 1)),
    floodOnRiverPct: Math.round(100 * floodedOnRiver / (floodedCells || 1)),
    cityCoveragePct: Math.round(100 * riverCells / GRID.elev.length)
  };
}

// which ghost river am I standing on, and how big is it?
function ghostAt(lat, lon) {
  if (!GHOST.built) return null;
  const i = cellAt({ lng: lon, lat });
  if (i < 0) return null;
  const a = GHOST.acc[i];
  if (a < 25) return null;
  // catchment area in km²
  const km2 = a * CELL_KM_X * CELL_KM_Y;
  return { acc: a, km2: +km2.toFixed(1), major: a >= 200 };
}

// ---------- draw them under the city ----------
function ghostFeatureCollection() {
  return { type: "FeatureCollection", features: GHOST.segments.map(s => ({
    type: "Feature",
    properties: { w: s.w, acc: Math.round(s.acc) },
    geometry: { type: "LineString", coordinates: [s.a, s.b] }
  })) };
}

function ensureGhostLayers() {
  if (map.getSource("ghost")) return;
  map.addSource("ghost", { type: "geojson", data: ghostFeatureCollection() });
  // a wide soft glow — the river "aura" seeping up through the streets
  map.addLayer({ id: "ghost-glow", type: "line", source: "ghost",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": "#00b4ff",
      "line-opacity": ["interpolate", ["linear"], ["get", "w"], 0, 0.10, 1, 0.34],
      "line-width": ["*", ["get", "w"], ["interpolate", ["linear"], ["zoom"], 10, 26, 16, 90]],
      "line-blur": 14
    } });
  // the channel itself
  map.addLayer({ id: "ghost-core", type: "line", source: "ghost",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["interpolate", ["linear"], ["get", "w"], 0, "#22c8ff", 1, "#e6f7ff"],
      "line-opacity": 0.9,
      "line-width": ["*", ["get", "w"], ["interpolate", ["linear"], ["zoom"], 10, 5, 16, 22]]
    } });
  // moving dashes = the water still flowing down there
  map.addLayer({ id: "ghost-flow", type: "line", source: "ghost",
    layout: { "line-cap": "butt" },
    paint: { "line-color": "#ffffff", "line-opacity": 0.45,
             "line-width": ["*", ["get", "w"], 3], "line-dasharray": [0, 4, 3] } });
}

let ghostStep = 0, ghostTimer = null;
const GHOST_DASH = [[0,4,3],[0.5,4,2.5],[1,4,2],[1.5,4,1.5],[2,4,1],[2.5,4,0.5],
                    [3,4,0],[0,0.5,3,3.5],[0,1,3,3],[0,1.5,3,2.5],[0,2,3,2],
                    [0,2.5,3,1.5],[0,3,3,1],[0,3.5,3,0.5]];
function animateGhost() {
  if (!GHOST.on) { ghostTimer = null; return; }
  ghostStep = (ghostStep + 1) % GHOST_DASH.length;
  try { map.setPaintProperty("ghost-flow", "line-dasharray", GHOST_DASH[ghostStep]); } catch (e) {}
  ghostTimer = setTimeout(() => requestAnimationFrame(animateGhost), 110);
}

// ---------- turn it on ----------
function toggleGhostRivers(force) {
  const want = force != null ? force : !GHOST.on;
  GHOST.on = want;
  const btn = document.getElementById("ghost-btn");
  if (btn) btn.classList.toggle("armed", want);

  if (want) {
    if (!GHOST.built) computeGhostRivers();
    ensureGhostLayers();
    map.getSource("ghost").setData(ghostFeatureCollection());
    ["ghost-glow", "ghost-core", "ghost-flow"].forEach(id =>
      map.setLayoutProperty(id, "visibility", "visible"));
    document.body.classList.add("ghosting");
    map.easeTo({ pitch: 55, duration: 1400 });
    if (!ghostTimer) animateGhost();
    showGhostPanel();
  } else {
    ["ghost-glow", "ghost-core", "ghost-flow"].forEach(id => {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none"); });
    document.body.classList.remove("ghosting");
    const p = document.getElementById("ghost-legend");
    if (p) p.classList.remove("show");
  }
}

// ---------- the readout ----------
const ghostPanel = document.createElement("div");
ghostPanel.id = "ghost-legend";
document.getElementById("map").appendChild(ghostPanel);

function showGhostPanel() {
  const s = GHOST.stats || ghostStats();
  ghostPanel.innerHTML = `
    <div class="gh-head">🌊 THE RIVERS STILL UNDER CHENNAI</div>
    <div class="gh-big">${s.riverLengthKm} km</div>
    <div class="gh-sub">of natural water channels, computed from real NASA ground heights.
      They were here before the city. The land never changed shape — we just built over them.</div>
    <div class="gh-rows">
      <div class="gh-row"><span>Built over</span><b>${s.builtOnRiverPct}%</b>
        <i>of the river network now has buildings on it</i></div>
      <div class="gh-row"><span>The proof</span><b>${s.floodOnRiverPct}%</b>
        <i>of the 2015 flood landed on these buried channels</i></div>
      <div class="gh-row"><span>Still drowning</span><b>${s.floodedRiverPct}%</b>
        <i>of the ghost rivers flood in a 494 mm storm</i></div>
    </div>
    <div class="gh-note">These are not drains anyone dug. They are the paths water
      has taken here for thousands of years — and still takes, underneath the streets.</div>`;
  ghostPanel.classList.add("show");
}

// ---------- the button ----------
const ghostBtn = document.createElement("button");
ghostBtn.id = "ghost-btn";
ghostBtn.textContent = "🌊";
ghostBtn.title = "Ghost Rivers — the natural waterways buried under the city";
document.getElementById("map").appendChild(ghostBtn);
ghostBtn.addEventListener("click", () => toggleGhostRivers());
