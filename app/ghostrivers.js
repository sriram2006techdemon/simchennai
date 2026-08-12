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

// ---------- 0: fill the pits ----------
// Real elevation data is full of small hollows. Left alone, water "falls in"
// and stops, so no rivers ever form — that is a data artefact, not reality
// (in the real world a hollow fills up and then overflows onward).
// This is the standard priority-flood fix every hydrologist applies first.
function fillDepressions(elev, rows, cols) {
  const n = rows * cols;
  const filled = new Float32Array(n).fill(Infinity);
  const done = new Uint8Array(n);
  // a small binary min-heap keyed on elevation
  const heap = [];
  const push = (i, v) => {
    heap.push([v, i]);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= heap[c][0]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]]; c = p;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let p = 0;
      for (;;) {
        const l = 2 * p + 1, r = l + 1;
        let m = p;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === p) break;
        [heap[p], heap[m]] = [heap[m], heap[p]]; p = m;
      }
    }
    return top;
  };

  // the sea and the map edges are where water is allowed to leave
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) {
      const i = r * cols + c;
      filled[i] = elev[i]; done[i] = 1; push(i, elev[i]);
    }
  }
  while (heap.length) {
    const [v, i] = pop();
    const r = Math.floor(i / cols), c = i % cols;
    for (let k = 0; k < 8; k++) {
      const rr = r + D8[k][0], cc = c + D8[k][1];
      if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
      const j = rr * cols + cc;
      if (done[j]) continue;
      // a cell can never be lower than the lowest path out of it
      filled[j] = Math.max(elev[j], v);
      done[j] = 1;
      push(j, filled[j]);
    }
  }
  return filled;
}

// ---------- 1 + 2: where does the water go, and how much collects? ----------
function computeGhostRivers() {
  const rows = CITY.rows, cols = CITY.cols, n = rows * cols;
  const raw = GRID.elev;
  const elev = fillDepressions(raw, rows, cols);   // pits filled first
  const dir = new Int8Array(n).fill(-1);
  const acc = new Float32Array(n).fill(1);   // every cell starts with its own rain

  // D8: each cell drains to its steepest downhill neighbour.
  // Chennai is very flat, so we also accept a tiny tie-breaking drop —
  // otherwise whole flat districts would have nowhere to send their water.
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      let best = -1, bestSlope = 0, flatBest = -1, flatLowest = Infinity;
      for (let k = 0; k < 8; k++) {
        const [dr, dc, dist] = D8[k];
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
        const j = rr * cols + cc;
        const slope = (elev[i] - elev[j]) / dist;
        if (slope > bestSlope) { bestSlope = slope; best = k; }
        // on dead-flat ground, drift toward the sea (east/lower raw elevation)
        if (elev[j] <= elev[i] && raw[j] < flatLowest) { flatLowest = raw[j]; flatBest = k; }
      }
      dir[i] = best >= 0 ? best : flatBest;
    }
  }

  // Accumulate downhill. Processing highest-first (on the FILLED surface, so
  // the order matches the flow directions) guarantees every cell's own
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
  // 12 cells upstream ≈ 2 km² of catchment — a real stream, not a puddle.
  const THRESHOLD = 12;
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

  // The honest test: are the buried channels MORE likely to flood than the
  // rest of the city? We compare the two rates directly rather than quoting a
  // single number that could just reflect how much of the city floods anyway.
  const n = GRID.elev.length;
  const isStream = new Uint8Array(n);
  GHOST.streams.forEach(i => isStream[i] = 1);
  let nonRiver = 0, nonRiverFlood = 0, builtAnyOnRiver = 0;
  for (let i = 0; i < n; i++) {
    if (isStream[i]) { if (GRID.builtup[i] > 0.05) builtAnyOnRiver++; continue; }
    nonRiver++;
    if (cellFlood(i, PHYS.RAIN_2015_MM, HIST) > 0.25) nonRiverFlood++;
  }
  const riverFloodRate = floodedRiverCells / (riverCells || 1);
  const otherFloodRate = nonRiverFlood / (nonRiver || 1);

  return {
    riverCells,
    riverLengthKm: Math.round(riverLengthKm),
    builtOnRiver,
    builtOnRiverPct: Math.round(100 * builtAnyOnRiver / (riverCells || 1)),
    buildingShareOnRiver: Math.round(100 * buildingsOnRiver / (totalBuildings || 1)),
    floodedRiverPct: Math.round(100 * riverFloodRate),
    otherFloodPct: Math.round(100 * otherFloodRate),
    riskRatio: +(riverFloodRate / (otherFloodRate || 1)).toFixed(2),
    cityCoveragePct: Math.round(100 * riverCells / n)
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
  if (map.getLayer("ghost-core")) return;
  if (!map.getSource("ghost"))
    map.addSource("ghost", { type: "geojson", data: ghostFeatureCollection() });

  // NOTE: MapLibre only allows a zoom expression at the TOP level of a paint
  // property — nesting one inside ["*"] makes addLayer fail silently. So zoom
  // goes outside and the per-river width goes in each output.
  // a wide soft glow — the river "aura" seeping up through the streets
  map.addLayer({ id: "ghost-glow", type: "line", source: "ghost",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": "#00b4ff",
      "line-opacity": ["interpolate", ["linear"], ["get", "w"], 0, 0.12, 1, 0.38],
      "line-width": ["interpolate", ["linear"], ["zoom"],
        10, ["*", ["get", "w"], 30],
        16, ["*", ["get", "w"], 110]],
      "line-blur": 14
    } });
  // the channel itself
  map.addLayer({ id: "ghost-core", type: "line", source: "ghost",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["interpolate", ["linear"], ["get", "w"], 0, "#22c8ff", 1, "#e6f7ff"],
      "line-opacity": 0.95,
      "line-width": ["interpolate", ["linear"], ["zoom"],
        10, ["*", ["get", "w"], 7],
        16, ["*", ["get", "w"], 26]]
    } });
  // moving dashes = the water still flowing down there
  if (!map.getLayer("ghost-flow"))
    map.addLayer({ id: "ghost-flow", type: "line", source: "ghost",
      layout: { "line-cap": "butt" },
      paint: { "line-color": "#ffffff", "line-opacity": 0.5,
               "line-width": ["*", ["get", "w"], 4], "line-dasharray": [0, 4, 3] } });

  // if any layer failed to attach, say so instead of showing an empty map
  const missing = ["ghost-glow", "ghost-core", "ghost-flow"].filter(id => !map.getLayer(id));
  if (missing.length) console.error("Ghost river layers failed to add:", missing);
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
        <i>of the buried channels now have buildings on them</i></div>
      <div class="gh-row"><span>Still drown</span><b>${s.floodedRiverPct}%</b>
        <i>of ghost-river land floods in a 494 mm storm, against
           ${s.otherFloodPct}% elsewhere (${s.riskRatio}× the risk)</i></div>
    </div>
    <div class="gh-note">These are not drains anyone dug. They are the paths water
      has taken here for thousands of years — and still takes, underneath the streets.
      Channels are derived from NASA ground heights using standard D8 flow
      accumulation after depression filling.</div>`;
  ghostPanel.classList.add("show");
}

// ---------- the button ----------
const ghostBtn = document.createElement("button");
ghostBtn.id = "ghost-btn";
ghostBtn.textContent = "🌊";
ghostBtn.title = "Ghost Rivers — the natural waterways buried under the city";
document.getElementById("map").appendChild(ghostBtn);
ghostBtn.addEventListener("click", () => toggleGhostRivers());
