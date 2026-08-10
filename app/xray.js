// xray.js — the Climate Report Card ("City Climate X-Ray").
// Every area gets: a heat score, a flood score, a grade A-E, and a
// recommended first fix. Computed LIVE from the same physics as the game —
// so fixing your area in Play mode genuinely improves its grade here.

const XRAY_RADIUS_KM = 2.4; // an "area" = cells within this distance of its centre

// Which cells belong to which area never changes — work it out once and keep it.
// (This was re-scanning all 5,184 cells for all 10 areas on every refresh.)
const XRAY_ZONE_CACHE = new Map();
function xrayZoneCells(area) {
  const key = area.name;
  if (XRAY_ZONE_CACHE.has(key)) return XRAY_ZONE_CACHE.get(key);
  const cells = [];
  for (let r = 0; r < CITY.rows; r++) for (let c = 0; c < CITY.cols; c++) {
    const i = r * CITY.cols + c;
    const lat = B.n - (r + 0.5) / CITY.rows * (B.n - B.s);
    const lon = B.w + (c + 0.5) / CITY.cols * (B.e - B.w);
    if (haversineKm(lat, lon, area.lat, area.lon) <= XRAY_RADIUS_KM) cells.push(i);
  }
  XRAY_ZONE_CACHE.set(key, cells);
  return cells;
}

function xrayStats(area) {
  const cells = xrayZoneCells(area);
  let lstSum = 0, flooded = 0, canopySum = 0, pop = 0;
  for (const i of cells) {
    lstSum += cellLST(i, state);
    if (cellFlood(i, PHYS.RAIN_2015_MM, state) > 0.25) flooded++;
    canopySum += GRID.canopy[i] + state.addedCanopy[i];
    pop += GRID.pop[i];
  }
  const n = cells.length || 1;
  const lst = lstSum / n;
  const floodPct = 100 * flooded / n;
  const canopyPct = 100 * canopySum / n;
  // scores 0 (great) … 100 (terrible)
  const heatScore = Math.max(0, Math.min(100, (lst - 30) / 6 * 100));
  const floodScore = Math.max(0, Math.min(100, floodPct * 1.6));
  const total = 0.55 * heatScore + 0.45 * floodScore;
  const grade = total < 25 ? "A" : total < 40 ? "B" : total < 55 ? "C" : total < 70 ? "D" : "E";
  return { name: area.name, lat: area.lat, lon: area.lon,
           lst: +lst.toFixed(1), floodPct: +floodPct.toFixed(0),
           canopyPct: +canopyPct.toFixed(0), heatScore: +heatScore.toFixed(0),
           floodScore: +floodScore.toFixed(0), total: +total.toFixed(0),
           grade, pop: Math.round(pop) };
}

const XRAY_GRADE_COLORS = { A: "#2ea043", B: "#58a6ff", C: "#d29922", D: "#f0883e", E: "#f85149" };

function xrayFixFor(s) {
  if (s.heatScore >= s.floodScore) {
    return s.canopyPct < 15 ? "🌳 trees first (canopy only " + s.canopyPct + "%) + 🏠 cool roofs"
                            : "🏠 cool roofs first, then more trees";
  }
  // flood-dominant: nearest dead lake if one is close, else fix the streets
  let bestName = "🕳 fix storm drains on these streets", bd = Infinity;
  LAKES.forEach((lk, i) => {
    if (state.lakeRestored[i]) return;
    const d = haversineKm(s.lat, s.lon, lk.lat, lk.lon);
    if (d < bd && d < 4) { bd = d; bestName = "💧 restore " + lk.name + " (" + d.toFixed(1) + " km away) + 🕳 drains"; }
  });
  return bestName;
}

let xraySelected = AREAS[2].name; // Velachery — a great default story (heat + floodplain)

function xrayCardHTML(s) {
  const col = XRAY_GRADE_COLORS[s.grade];
  return `<div class="xray-head">
      <div class="xray-grade" style="background:${col}">${s.grade}</div>
      <div><h3 style="margin:0">${esc(s.name)}</h3>
      <small>${s.pop.toLocaleString()} residents in this zone</small></div>
    </div>
    <div class="xray-rows">
      <div>🌡 Heat score <b>${s.heatScore}/100</b> <small>(surface ${s.lst}°C)</small></div>
      <div>💧 Flood score <b>${s.floodScore}/100</b> <small>(${s.floodPct}% of zone floods at 494 mm)</small></div>
      <div>🌳 Tree cover <b>${s.canopyPct}%</b></div>
      <div class="xray-fix">First fix: ${xrayFixFor(s)}</div>
    </div>`;
}

function buildXray() {
  const stats = AREAS.map(xrayStats).sort((a, b) => b.total - a.total); // worst first
  // the report card for the selected area
  const sel = stats.find(s => s.name === xraySelected) || stats[0];
  document.getElementById("xray-card").innerHTML = xrayCardHTML(sel);
  // the city-wide priority list
  document.getElementById("xray-rank").innerHTML = stats.map((s, i) =>
    `<div class="xray-row${s.name === xraySelected ? " sel" : ""}" data-area="${esc(s.name)}">
       <span class="xray-chip" style="background:${XRAY_GRADE_COLORS[s.grade]}">${s.grade}</span>
       <span class="xray-name">${i + 1}. ${esc(s.name)}</span>
       <span class="xray-scores">🌡${s.heatScore} 💧${s.floodScore}</span>
     </div>`).join("");
  document.querySelectorAll(".xray-row").forEach(row =>
    row.addEventListener("click", () => { xraySelected = row.dataset.area; buildXray(); }));
  // grade circles on the 3D map
  if (mapReady) {
    const fc = { type: "FeatureCollection", features: stats.map(s => ({
      type: "Feature",
      properties: { grade: s.grade, color: XRAY_GRADE_COLORS[s.grade], label: `${s.name}  ${s.grade}` },
      geometry: { type: "Point", coordinates: [s.lon, s.lat] } })) };
    if (!map.getSource("zones")) {
      map.addSource("zones", { type: "geojson", data: fc });
      map.addLayer({ id: "zones-circles", type: "circle", source: "zones",
        paint: { "circle-radius": 16, "circle-color": ["get", "color"], "circle-opacity": 0.85,
                 "circle-stroke-color": "#0d1117", "circle-stroke-width": 2 } });
      map.addLayer({ id: "zones-labels", type: "symbol", source: "zones",
        layout: { "text-field": ["get", "label"], "text-size": 12, "text-offset": [0, 1.8],
                  "text-anchor": "top" },
        paint: { "text-color": "#ffffff", "text-halo-color": "#0d1117", "text-halo-width": 1.5 } });
    } else map.getSource("zones").setData(fc);
    map.setLayoutProperty("zones-circles", "visibility", state.mode === "xray" ? "visible" : "none");
    map.setLayoutProperty("zones-labels", "visibility", state.mode === "xray" ? "visible" : "none");
  }
}

// hide the grade circles when leaving X-Ray mode
document.querySelectorAll(".mode-btn").forEach(btn =>
  btn.addEventListener("click", () => {
    if (mapReady && map.getLayer("zones-circles")) {
      const vis = state.mode === "xray" ? "visible" : "none";
      map.setLayoutProperty("zones-circles", "visibility", vis);
      map.setLayoutProperty("zones-labels", "visibility", vis);
    }
  }));

// clicking the map in X-Ray mode selects the nearest area
map.on("click", e => {
  if (state.mode !== "xray") return;
  let best = AREAS[0], bd = Infinity;
  for (const a of AREAS) {
    const d = haversineKm(e.lngLat.lat, e.lngLat.lng, a.lat, a.lon);
    if (d < bd) { bd = d; best = a; }
  }
  xraySelected = best.name;
  buildXray();
});

// the area dropdown ("type your address" without needing a geocoder)
const xraySel = document.getElementById("xray-area");
AREAS.forEach(a => {
  const o = document.createElement("option");
  o.value = a.name; o.textContent = a.name;
  xraySel.appendChild(o);
});
xraySel.value = xraySelected;
xraySel.addEventListener("change", () => { xraySelected = xraySel.value; buildXray(); });

// give the AI planner the worst ward, so it can answer "who needs help first?"
function xrayWorstSummary() {
  const worst = AREAS.map(xrayStats).sort((a, b) => b.total - a.total)[0];
  return `${worst.name} (grade ${worst.grade}: heat ${worst.heatScore}/100, flood ${worst.floodScore}/100 — ${xrayFixFor(worst)})`;
}
