// explorer.js — EXPLORER MODE: walk a person through the real Chennai.
//
// You control a citizen standing on a real street, with real OSM buildings
// around you. Walk with W/A/S/D or the arrow keys. Real reported problems
// glow in the world; walk up to one and press F to fix it on the spot.
//
// HONEST LIMIT (tell judges this plainly): you walk the real street network
// and real building footprints/heights from OpenStreetMap. You cannot walk
// *inside* buildings — no open dataset contains Chennai's building interiors.

const EX = {
  on: false,
  lat: 13.0405, lon: 80.2337,   // start: Thyagaraya Road, T. Nagar
  heading: 20,                  // degrees
  speed: 0,
  keys: {},
  autopilot: false,
  autoBoost: 1,
  lastMs: 0,
  raf: null,
  prev: null,
  nearest: null
};

// Tuned by feel: walking ≈ 110 km/h covers a neighbourhood quickly but stays
// steerable; sprinting ≈ 430 km/h crosses the city without losing control.
const WALK_SPEED_MPS = 30;
const SPRINT_MULT = 4.0;        // hold Shift to race

// ---------- the avatar + HUD ----------
const exAvatar = document.createElement("div");
exAvatar.id = "ex-avatar";
// A low-poly 3D character, built from CSS-transformed panels (no engine, no
// download). Third-person: the camera sits behind, so the character faces away
// from you and turns as you turn.
exAvatar.innerHTML = `
  <div class="ex-shadow"></div>
  <div class="ex-rig">
    <div class="ex-part ex-head"><span class="ex-face"></span></div>
    <div class="ex-part ex-torso"></div>
    <div class="ex-part ex-pack"></div>
    <div class="ex-limb ex-arm-l"></div>
    <div class="ex-limb ex-arm-r"></div>
    <div class="ex-limb ex-leg-l"></div>
    <div class="ex-limb ex-leg-r"></div>
  </div>`;
document.getElementById("map").appendChild(exAvatar);

const exHud = document.createElement("div");
exHud.id = "ex-hud";
exHud.innerHTML = `
  <div id="ex-street">—</div>
  <div id="ex-target"></div>
  <div id="ex-keys">W A S D walk · <b>Shift</b> sprint · <b>G</b> auto-walk to problem · <b>F</b> fix · <b>Esc</b> exit</div>`;
document.getElementById("map").appendChild(exHud);

const exPrompt = document.createElement("div");
exPrompt.id = "ex-prompt";
document.getElementById("map").appendChild(exPrompt);

// ---------- entering / leaving ----------
function enterExplorer(lat, lon) {
  EX.prev = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
  EX.on = true;
  if (lat != null) { EX.lat = lat; EX.lon = lon; }
  document.body.classList.add("exploring");
  map.easeTo({ center: [EX.lon, EX.lat], zoom: 18, pitch: 75, bearing: EX.heading, duration: 2000 });
  map.dragRotate.disable(); map.dragPan.disable(); map.scrollZoom.disable();
  if (typeof toast === "function") toast("🧍 You are standing in Chennai. Walk with W A S D.", "gold");
  ensureMiniMap();
  setTimeout(() => { if (miniMap) miniMap.resize(); }, 300);
  exStep();
  updateExplorerWorld();
}
function exitExplorer() {
  EX.on = false;
  document.body.classList.remove("exploring");
  cancelAnimationFrame(EX.raf);
  map.dragRotate.enable(); map.dragPan.enable(); map.scrollZoom.enable();
  exPrompt.classList.remove("show");
  if (EX.prev) map.easeTo({ ...EX.prev, duration: 1600 });
}

// ---------- movement ----------
addEventListener("keydown", e => {
  if (!EX.on) return;
  EX.keys[e.key.toLowerCase()] = true;
  if (e.key === "Escape") exitExplorer();
  if (e.key.toLowerCase() === "f") fixHere();
  if (e.key.toLowerCase() === "g") {           // G = guide me there
    EX.autopilot = !EX.autopilot;
    if (typeof toast === "function")
      toast(EX.autopilot ? "🧭 Auto-walking to the problem…" : "🧭 Autopilot off", "gold");
  }
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(e.key.toLowerCase())) e.preventDefault();
});
addEventListener("keyup", e => { EX.keys[e.key.toLowerCase()] = false; });

function exStep() {
  if (!EX.on) return;
  const k = EX.keys;
  let fwd = (k.w || k.arrowup ? 1 : 0) - (k.s || k.arrowdown ? 1 : 0);
  const strafe = (k.d ? 1 : 0) - (k.a ? 1 : 0);
  const turn = (k.e || k.arrowright ? 1 : 0) - (k.q || k.arrowleft ? 1 : 0);
  if (fwd) EX.autopilot = false;      // any manual input takes back control

  if (turn) { EX.heading = (EX.heading + turn * 3.4 + 360) % 360; EX.autopilot = false; }

  // AUTOPILOT: steer toward the nearest unsolved problem, hands-free
  let autoFwd = 0;
  if (EX.autopilot && EX.nearest) {
    const want = bearingTo(EX.lat, EX.lon, EX.nearest.lat, EX.nearest.lon);
    let diff = ((want - EX.heading + 540) % 360) - 180;   // -180..180
    EX.heading = (EX.heading + Math.max(-3.2, Math.min(3.2, diff)) + 360) % 360;
    const distM = haversineKm(EX.lat, EX.lon, EX.nearest.lat, EX.nearest.lon) * 1000;
    // Autopilot RUNS: far away = full sprint, easing off as you arrive so you
    // don't overshoot the problem.
    EX.autoBoost = distM > 1500 ? 3.0 : distM > 600 ? 2.2 : distM > 200 ? 1.4 : 1.0;
    if (distM > 90) autoFwd = 1;                          // walk until we arrive
    else { EX.autopilot = false; if (typeof toast === "function") toast("📍 You've arrived — press F to fix it", "gold"); }
  }

  if (autoFwd) fwd = autoFwd;

  // Use REAL elapsed time, not an assumed 60 fps. With a fixed 1/60 the
  // character silently moved slower whenever the 3D map dropped frames —
  // the HUD said 432 km/h while it actually travelled about 100 km/h.
  const nowMs = performance.now();
  const dt = Math.min(0.1, (nowMs - (EX.lastMs || nowMs)) / 1000);  // cap so a stall can't teleport you
  EX.lastMs = nowMs;

  if (fwd || strafe) {
    const autoRunning = EX.autopilot && EX.autoBoost > 1;
    const sprinting = k.shift || autoRunning;
    const speed = WALK_SPEED_MPS *
      (k.shift ? SPRINT_MULT : autoRunning ? SPRINT_MULT * (EX.autoBoost / 3) : 1);
    exAvatar.classList.toggle("sprinting", !!sprinting);
    const rad = EX.heading * Math.PI / 180;
    // forward is where you're facing; strafe is 90° to the right
    const dN = (Math.cos(rad) * fwd - Math.sin(rad) * strafe) * speed * dt;
    const dE = (Math.sin(rad) * fwd + Math.cos(rad) * strafe) * speed * dt;
    EX.lat += dN / 111320;
    EX.lon += dE / (111320 * Math.cos(EX.lat * Math.PI / 180));
    // stay inside the city box
    EX.lat = Math.min(B.n - 0.002, Math.max(B.s + 0.002, EX.lat));
    EX.lon = Math.min(B.e - 0.002, Math.max(B.w + 0.002, EX.lon));
    // sprinting pulls the camera back and lower — the classic speed feel
    const wantZoom = sprinting ? 16.6 : 18;
    if (Math.abs(map.getZoom() - wantZoom) > 0.02) map.setZoom(map.getZoom() + (wantZoom - map.getZoom()) * 0.12);
    map.jumpTo({ center: [EX.lon, EX.lat], bearing: EX.heading });
    exAvatar.classList.add("walking");
    document.body.classList.toggle("sprint-fx", !!sprinting);
    EX.speed = Math.round(speed * 3.6);           // km/h for the HUD
    updateExplorerWorld(true);
  } else {
    exAvatar.classList.remove("walking", "sprinting");
    document.body.classList.remove("sprint-fx");
    EX.speed = 0;
    if (turn) map.jumpTo({ center: [EX.lon, EX.lat], bearing: EX.heading });
  }
  EX.raf = requestAnimationFrame(exStep);
}

// which way is the target, in compass degrees?
function bearingTo(lat1, lon1, lat2, lon2) {
  const d = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * d) * Math.cos(lat2 * d);
  const x = Math.cos(lat1 * d) * Math.sin(lat2 * d) -
            Math.sin(lat1 * d) * Math.cos(lat2 * d) * Math.cos((lon2 - lon1) * d);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

// ---------- what am I standing on / near? ----------
let exTick = 0;
// `throttled` is only true when called from the 60 fps walk loop; direct calls
// (arriving somewhere, fixing something) must always refresh the HUD.
function updateExplorerWorld(throttled) {
  if (!EX.on) return;
  if (throttled && exTick++ % 6) return;   // 10 Hz from the walk loop is plenty

  // the real street under your feet (read from the vector tiles)
  const pt = map.project([EX.lon, EX.lat]);
  let streetName = "";
  try {
    // widen the search until something named turns up: streets first, then
    // any named place (park, neighbourhood) so you always know where you are
    for (const pad of [40, 110, 260]) {
      const feats = map.queryRenderedFeatures([[pt.x - pad, pt.y - pad], [pt.x + pad, pt.y + pad]]);
      const named = feats.filter(f => f.properties && f.properties.name);
      const road = named.find(f => /road|street|highway|transportation/i.test(f.sourceLayer || ""));
      const place = named.find(f => /place|neighbourhood|suburb|park/i.test(f.sourceLayer || ""));
      streetName = (road && road.properties.name) || (place && place.properties.name) ||
                   (named[0] && named[0].properties.name) || "";
      if (streetName) break;
    }
  } catch (e) { /* tiles still loading */ }
  updateMiniMap();
  const cell = cellAt({ lng: EX.lon, lat: EX.lat });
  const temp = cell >= 0 ? cellLST(cell, state).toFixed(1) : "—";
  const flood = cell >= 0 ? Math.round(cellFlood(cell, PHYS.RAIN_2015_MM, state) * 100) : 0;
  document.getElementById("ex-street").innerHTML =
    `📍 <b>${esc(streetName || "Somewhere in Chennai")}</b>
     <span class="ex-stat">🌡 ${temp}°C</span>
     <span class="ex-stat ${flood > 25 ? "bad" : ""}">💧 ${flood}% flood risk</span>
     ${EX.speed ? `<span class="ex-stat speed">⚡ ${EX.speed} km/h</span>` : ""}`;

  // nearest unsolved reported problem
  const solved = (typeof solvedNews === "function") ? solvedNews() : [];
  let best = null, bd = Infinity;
  for (const n of (typeof NEWS !== "undefined" ? NEWS : [])) {
    if (solved.includes(n.id)) continue;
    const d = haversineKm(EX.lat, EX.lon, n.lat, n.lon) * 1000;
    if (d < bd) { bd = d; best = n; }
  }
  EX.nearest = best;
  const tEl = document.getElementById("ex-target");
  if (best) {
    const bearing = (Math.atan2(
      Math.sin((best.lon - EX.lon) * Math.PI / 180) * Math.cos(best.lat * Math.PI / 180),
      Math.cos(EX.lat * Math.PI / 180) * Math.sin(best.lat * Math.PI / 180) -
      Math.sin(EX.lat * Math.PI / 180) * Math.cos(best.lat * Math.PI / 180) * Math.cos((best.lon - EX.lon) * Math.PI / 180)
    ) * 180 / Math.PI - EX.heading + 720) % 360;
    const arrow = ["⬆️", "↗️", "➡️", "↘️", "⬇️", "↙️", "⬅️", "↖️"][Math.round(bearing / 45) % 8];
    tEl.innerHTML = `${arrow} <b>${esc(best.tag)}</b> problem · ${bd < 1000 ? Math.round(bd) + " m" : (bd / 1000).toFixed(1) + " km"} away` +
      (EX.autopilot ? ` <span class="ex-auto">🧭 auto-walking</span>` : ` <span class="ex-hintkey">press G</span>`);
    // close enough to act?
    if (bd < 150) {
      exPrompt.innerHTML = `<b>${esc(best.head)}</b><br>Press <kbd>F</kbd> to ${esc(best.fixText)}`;
      exPrompt.classList.add("show");
    } else exPrompt.classList.remove("show");
  } else {
    tEl.innerHTML = `✅ Every reported problem here is solved.`;
    exPrompt.classList.remove("show");
  }
}

// ---------- fix the problem you are standing at ----------
function fixHere() {
  const n = EX.nearest;
  if (!n) return;
  const d = haversineKm(EX.lat, EX.lon, n.lat, n.lon) * 1000;
  if (d > 150) { if (typeof toast === "function") toast("Walk closer to the problem first"); return; }

  const wasMode = state.mode, wasTool = state.tool;
  state.mode = "play";                       // fixes are Play-mode actions
  if (n.fix === "lake") {
    let li = -1, ld = Infinity;
    LAKES.forEach((lk, i) => {
      const dd = haversineKm(n.lat, n.lon, lk.lat, lk.lon);
      if (dd < ld) { ld = dd; li = i; }
    });
    state.tool = "lake";
    if (li >= 0) onLakeClick(li);
  } else {
    state.tool = n.fix;
    handleMapClick({ lng: EX.lon, lat: EX.lat });
  }
  state.mode = wasMode; state.tool = wasTool;
  if (typeof checkNewsSolved === "function") checkNewsSolved();
  updateExplorerWorld();
}

// ---------- MINI-MAP: the Free Fire style radar, top-right ----------
// A second, small, top-down map that follows you, with the problems marked
// and a cone showing which way you're facing.
const miniWrap = document.createElement("div");
miniWrap.id = "ex-mini";
miniWrap.innerHTML = `<div id="ex-mini-map"></div>
  <div id="ex-mini-cone"></div>
  <div id="ex-mini-me"></div>
  <div id="ex-mini-label">RADAR</div>`;
document.getElementById("map").appendChild(miniWrap);

let miniMap = null;
function ensureMiniMap() {
  if (miniMap) return miniMap;
  miniMap = new maplibregl.Map({
    container: "ex-mini-map",
    style: "https://tiles.openfreemap.org/styles/liberty",
    center: [EX.lon, EX.lat], zoom: 13.4,
    interactive: false, attributionControl: false
  });
  miniMap.on("load", () => {
    if (typeof darkenBasemap === "function") {
      // reuse the night palette by running the same recolouring on this map
      const saved = window.map; window.map = miniMap;
      try { darkenBasemap(); } finally { window.map = saved; }
    }
    miniMap.addSource("mini-problems", { type: "geojson", data: miniProblemData() });
    miniMap.addLayer({ id: "mini-problems", type: "circle", source: "mini-problems",
      paint: { "circle-radius": 5,
               "circle-color": ["case", ["==", ["get", "solved"], 1], "#34d17a", "#ff5c5c"],
               "circle-stroke-color": "#05080f", "circle-stroke-width": 1.5 } });
  });
  return miniMap;
}
function miniProblemData() {
  const solved = (typeof solvedNews === "function") ? solvedNews() : [];
  return { type: "FeatureCollection",
    features: (typeof NEWS !== "undefined" ? NEWS : []).map(n => ({
      type: "Feature", properties: { solved: solved.includes(n.id) ? 1 : 0 },
      geometry: { type: "Point", coordinates: [n.lon, n.lat] } })) };
}
function updateMiniMap() {
  if (!miniMap || !EX.on) return;
  miniMap.jumpTo({ center: [EX.lon, EX.lat] });
  const cone = document.getElementById("ex-mini-cone");
  if (cone) cone.style.transform = `translate(-50%, -100%) rotate(${EX.heading}deg)`;
  if (miniMap.getSource("mini-problems")) miniMap.getSource("mini-problems").setData(miniProblemData());
}

// ---------- the button that starts it ----------
const exBtn = document.createElement("button");
exBtn.id = "ex-btn";
exBtn.textContent = "🧍";
exBtn.title = "Explorer Mode — walk the real streets of Chennai";
document.getElementById("map").appendChild(exBtn);
exBtn.addEventListener("click", () => EX.on ? exitExplorer() : enterExplorer());

// let the news feed drop you at a problem on foot
function walkToProblem(id) {
  const n = NEWS.find(x => x.id === id);
  if (!n) return;
  // start ~250 m away so you actually walk up to it, and steer there for you
  enterExplorer(n.lat - 0.0022, n.lon - 0.0016);
  setTimeout(() => { EX.autopilot = true; }, 2400);
}
