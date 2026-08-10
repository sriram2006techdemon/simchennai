// drainage.js — the UNDERGROUND DRAINAGE BLUEPRINT, in 3D.
//
// Real storm drains run under the roads, so we build the network from
// Chennai's actual street grid (OpenStreetMap). Then the important part:
// water flows downhill, so we use the REAL NASA elevation to work out which
// way each pipe drains — and where it can't drain at all.
//
// A pipe is in trouble when the ground ahead of it is not lower than the
// ground behind it. Those are the "nowhere to go" segments: the places where
// water sits in the street no matter how much you dig. That is the honest,
// physical reason Chennai floods where it does.
//
// Colours:  cyan = flows away fine     amber = sluggish (very flat)
//           red  = nowhere to drain    green = you fixed it in the game

const DRAIN = {
  on: false,
  loaded: false,
  segments: [],     // {a:[lon,lat], b:[lon,lat], drop, grade, cell}
  DEPTH: 14         // how far below the street the pipes sit, in metres
};

// small status helper — uses the toast system if it's loaded yet
function drainSay(msg) {
  if (typeof toast === "function") toast(msg);
  const el = document.getElementById("drain-legend");
  if (el && !el.classList.contains("show")) {
    el.innerHTML = `<div class="dl-head">🕳 UNDERGROUND DRAINAGE</div><div class="dl-note">${esc(msg)}</div>`;
    el.classList.add("show");
  }
}

// ---------- get the real street network ----------
async function loadDrainNetwork() {
  if (DRAIN.loaded) return true;
  drainSay("Reading Chennai's street network…");
  const bbox = `${B.s},${B.w},${B.n},${B.e}`;
  // main roads only: these are the ones with real storm water drains beneath
  const q = `[out:json][timeout:120];
    way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"](${bbox});
    out geom 3000;`;
  let json;
  try {
    json = await overpass(q);                     // reuse realdata.js's helper
  } catch (e) {
    drainSay("Street data unavailable — showing drains along the game grid instead.");
    buildFallbackNetwork();
    DRAIN.loaded = true;
    return true;
  }

  const segs = [];
  for (const way of json.elements || []) {
    const g = way.geometry;
    if (!g || g.length < 2) continue;
    // sample every few points so the network stays light enough to animate
    for (let i = 0; i + 3 < g.length; i += 3) {
      const a = g[i], b = g[Math.min(i + 3, g.length - 1)];
      const ca = cellAt({ lng: a.lon, lat: a.lat });
      const cb = cellAt({ lng: b.lon, lat: b.lat });
      if (ca < 0 || cb < 0) continue;
      const drop = GRID.elev[ca] - GRID.elev[cb];          // + means it flows a→b
      const lenKm = haversineKm(a.lat, a.lon, b.lat, b.lon);
      segs.push({
        a: [a.lon, a.lat], b: [b.lon, b.lat],
        drop, grade: lenKm > 0 ? drop / (lenKm * 1000) : 0, // metres fall per metre
        cell: ca
      });
    }
  }
  DRAIN.segments = segs;
  DRAIN.loaded = true;
  drainSay(`${segs.length.toLocaleString()} drain segments mapped under real roads.`);
  return true;
}

// If OpenStreetMap can't be reached, still show a believable grid network.
function buildFallbackNetwork() {
  const segs = [];
  const stepR = 3, stepC = 3;
  for (let r = 0; r < CITY.rows - stepR; r += stepR) {
    for (let c = 0; c < CITY.cols - stepC; c += stepC) {
      const i = r * CITY.cols + c;
      const lat1 = B.n - (r + 0.5) / CITY.rows * (B.n - B.s);
      const lon1 = B.w + (c + 0.5) / CITY.cols * (B.e - B.w);
      [[r + stepR, c], [r, c + stepC]].forEach(([r2, c2]) => {
        const j = r2 * CITY.cols + c2;
        if (j >= N) return;
        const lat2 = B.n - (r2 + 0.5) / CITY.rows * (B.n - B.s);
        const lon2 = B.w + (c2 + 0.5) / CITY.cols * (B.e - B.w);
        const drop = GRID.elev[i] - GRID.elev[j];
        const lenKm = haversineKm(lat1, lon1, lat2, lon2);
        segs.push({ a: [lon1, lat1], b: [lon2, lat2], drop,
                    grade: lenKm > 0 ? drop / (lenKm * 1000) : 0, cell: i });
      });
    }
  }
  DRAIN.segments = segs;
}

// ---------- classify and colour each pipe ----------
// Real engineering rule of thumb: a storm drain needs a fall of roughly
// 1 in 500 (0.002) to keep water moving. Below that it silts and stalls.
const GRADE_OK = 0.002;
const GRADE_SLOW = 0.0005;

function drainFeatures() {
  const feats = [];
  for (const s of DRAIN.segments) {
    const fixed = state.drains[s.cell] > 0.2;
    let status, color;
    if (fixed)                      { status = "fixed";   color = "#34d17a"; }
    else if (s.grade >= GRADE_OK)   { status = "flowing"; color = "#22c8ff"; }
    else if (s.grade >= GRADE_SLOW) { status = "slow";    color = "#ffb020"; }
    else                            { status = "stuck";   color = "#ff4d4d"; }
    feats.push({
      type: "Feature",
      properties: { color, status, grade: +s.grade.toFixed(5) },
      geometry: { type: "LineString", coordinates: [s.a, s.b] }
    });
  }
  return { type: "FeatureCollection", features: feats };
}

function drainStats() {
  let flowing = 0, slow = 0, stuck = 0, fixed = 0;
  for (const s of DRAIN.segments) {
    if (state.drains[s.cell] > 0.2) fixed++;
    else if (s.grade >= GRADE_OK) flowing++;
    else if (s.grade >= GRADE_SLOW) slow++;
    else stuck++;
  }
  return { flowing, slow, stuck, fixed, total: DRAIN.segments.length };
}

// ---------- draw it under the ground ----------
function ensureDrainLayers() {
  if (map.getSource("drains")) return;
  map.addSource("drains", { type: "geojson", data: { type: "FeatureCollection", features: [] } });

  // the pipes themselves — a glow underneath, a bright core on top
  map.addLayer({
    id: "drains-glow", type: "line", source: "drains",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["get", "color"], "line-opacity": 0.28,
      "line-width": ["interpolate", ["linear"], ["zoom"], 10, 5, 16, 16],
      "line-blur": 5
    }
  });
  map.addLayer({
    id: "drains-core", type: "line", source: "drains",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["get", "color"], "line-opacity": 0.95,
      "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.2, 16, 4]
    }
  });
  // dashes that crawl along the pipe, showing water actually moving
  map.addLayer({
    id: "drains-flow", type: "line", source: "drains",
    filter: ["!=", ["get", "status"], "stuck"],
    layout: { "line-cap": "butt" },
    paint: {
      "line-color": "#ffffff", "line-opacity": 0.5,
      "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.8, 16, 2.4],
      "line-dasharray": [0, 4, 3]
    }
  });
}

// animate the dashes so the water visibly flows
let flowStep = 0, flowRAF = null;
const DASH_CYCLE = [[0,4,3],[0.5,4,2.5],[1,4,2],[1.5,4,1.5],[2,4,1],[2.5,4,0.5],
                    [3,4,0],[0,0.5,3,3.5],[0,1,3,3],[0,1.5,3,2.5],[0,2,3,2],
                    [0,2.5,3,1.5],[0,3,3,1],[0,3.5,3,0.5]];
function animateFlow() {
  if (!DRAIN.on) { flowRAF = null; return; }
  flowStep = (flowStep + 1) % DASH_CYCLE.length;
  try { map.setPaintProperty("drains-flow", "line-dasharray", DASH_CYCLE[flowStep]); } catch (e) {}
  flowRAF = setTimeout(() => requestAnimationFrame(animateFlow), 90);
}

// ---------- blueprint look: ghost the city so you see underground ----------
const GHOSTED = [];
function setBlueprint(on) {
  for (const layer of map.getStyle().layers) {
    if (layer.id.startsWith("drains")) continue;
    try {
      if (layer.type === "fill-extrusion") {
        if (on) {
          GHOSTED.push([layer.id, "fill-extrusion-opacity", map.getPaintProperty(layer.id, "fill-extrusion-opacity")]);
          map.setPaintProperty(layer.id, "fill-extrusion-opacity", 0.13);
        }
      } else if (layer.type === "fill" || layer.type === "line") {
        if (on) {
          const p = layer.type === "fill" ? "fill-opacity" : "line-opacity";
          GHOSTED.push([layer.id, p, map.getPaintProperty(layer.id, p)]);
          map.setPaintProperty(layer.id, p, 0.22);
        }
      }
    } catch (e) {}
  }
  if (!on) {
    while (GHOSTED.length) {
      const [id, prop, val] = GHOSTED.pop();
      try { map.setPaintProperty(id, prop, val === undefined ? 1 : val); } catch (e) {}
    }
  }
  document.body.classList.toggle("blueprint", on);
}

// ---------- turn it on / off ----------
async function toggleDrainage(force) {
  const want = force != null ? force : !DRAIN.on;
  if (want === DRAIN.on) return;
  DRAIN.on = want;
  const btn = document.getElementById("drain-btn");
  if (btn) btn.classList.toggle("armed", want);

  if (want) {
    await loadDrainNetwork();
    ensureDrainLayers();
    map.getSource("drains").setData(drainFeatures());
    ["drains-glow", "drains-core", "drains-flow"].forEach(id =>
      map.setLayoutProperty(id, "visibility", "visible"));
    setBlueprint(true);
    // tilt down as if lifting the street off the pipes
    map.easeTo({ pitch: 62, duration: 1400 });
    if (!flowRAF) animateFlow();
    showDrainLegend();
  } else {
    ["drains-glow", "drains-core", "drains-flow"].forEach(id => {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none");
    });
    setBlueprint(false);
    hideDrainLegend();
  }
}

function refreshDrainage() {
  if (DRAIN.on && map.getSource("drains")) {
    map.getSource("drains").setData(drainFeatures());
    showDrainLegend();
  }
}

// ---------- the legend / readout ----------
const drainPanel = document.createElement("div");
drainPanel.id = "drain-legend";
document.getElementById("map").appendChild(drainPanel);

function showDrainLegend() {
  const s = drainStats();
  const pct = n => Math.round(100 * n / (s.total || 1));
  drainPanel.innerHTML = `
    <div class="dl-head">🕳 UNDERGROUND DRAINAGE · BLUEPRINT</div>
    <div class="dl-row"><i style="background:#22c8ff"></i> Flows away fine
      <b>${s.flowing.toLocaleString()}</b><span>${pct(s.flowing)}%</span></div>
    <div class="dl-row"><i style="background:#ffb020"></i> Sluggish — very flat
      <b>${s.slow.toLocaleString()}</b><span>${pct(s.slow)}%</span></div>
    <div class="dl-row"><i style="background:#ff4d4d"></i> Nowhere to drain
      <b>${s.stuck.toLocaleString()}</b><span>${pct(s.stuck)}%</span></div>
    <div class="dl-row"><i style="background:#34d17a"></i> You fixed these
      <b>${s.fixed.toLocaleString()}</b><span>${pct(s.fixed)}%</span></div>
    <div class="dl-note">Flow direction comes from real NASA ground heights.
      A drain needs a fall of about 1 in 500 to keep moving; red pipes have
      almost none, so the water simply stays in the street.</div>`;
  drainPanel.classList.add("show");
}
function hideDrainLegend() { drainPanel.classList.remove("show"); }

// ---------- the button ----------
const drainBtn = document.createElement("button");
drainBtn.id = "drain-btn";
drainBtn.textContent = "🕳";
drainBtn.title = "Underground drainage blueprint (3D)";
document.getElementById("map").appendChild(drainBtn);
drainBtn.addEventListener("click", () => toggleDrainage());
