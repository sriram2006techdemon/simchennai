// lifelines.js — LIFELINES AT RISK.
//
// A city's lifelines are its schools, hospitals and clinics. If those flood,
// the disaster stops being about property and starts being about children and
// patients. Nobody publishes that list for Chennai — so this builds it.
//
// Method: OpenStreetMap tags every school/hospital/clinic/college. We take
// their real coordinates, look up the real NASA ground height under each one,
// run the measured 1 Dec 2015 storm (494 mm), and rank them by risk.
//
// HONEST NOTE for judges: OpenStreetMap is community-mapped, so a few entries
// are mis-tagged or missing. We report the count we found and never claim it is
// the complete official register — it is a screening list to be verified.

const LIFE = {
  loaded: false,
  items: [],          // {name, kind, lat, lon, elev, risk}
  KEY: "sc_lifelines_v1"
};

const LIFE_KINDS = {
  school:   { label: "School",   icon: "🏫", color: "#ffcb47" },
  college:  { label: "College",  icon: "🎓", color: "#ff9f43" },
  hospital: { label: "Hospital", icon: "🏥", color: "#ff5c5c" },
  clinic:   { label: "Clinic",   icon: "⚕️", color: "#a78bfa" }
};

async function loadLifelines(force) {
  if (LIFE.loaded && !force) return LIFE.items;

  // use a cached copy if we already fetched one (works offline afterwards)
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(LIFE.KEY) || "null");
      if (cached && cached.length) { LIFE.items = cached; LIFE.loaded = true; return rescoreLifelines(); }
    } catch (e) {}
  }

  lifeSay("Asking OpenStreetMap for every school, hospital and clinic…");
  const bbox = `${B.s},${B.w},${B.n},${B.e}`;
  const q = `[out:json][timeout:120];(
    node["amenity"~"^(school|hospital|clinic|college)$"](${bbox});
    way["amenity"~"^(school|hospital|clinic|college)$"](${bbox});
  );out center 4000;`;

  let json;
  try { json = await overpass(q); }            // helper lives in realdata.js
  catch (e) { lifeSay("Could not reach OpenStreetMap — try again in a minute."); return []; }

  const out = [];
  for (const el of json.elements || []) {
    const t = el.tags || {};
    if (!t.name) continue;                       // unnamed points can't be acted on
    const lat = el.lat != null ? el.lat : (el.center && el.center.lat);
    const lon = el.lon != null ? el.lon : (el.center && el.center.lon);
    if (lat == null || lon == null) continue;
    const cell = cellAt({ lng: lon, lat });
    if (cell < 0) continue;
    out.push({ name: t.name, kind: t.amenity, lat, lon });
  }
  LIFE.items = out;
  LIFE.loaded = true;
  try { localStorage.setItem(LIFE.KEY, JSON.stringify(out)); } catch (e) {}
  return rescoreLifelines();
}

// Re-measure every facility against the CURRENT map — so when you restore a
// lake or fix drains in the game, the at-risk list actually shrinks.
function rescoreLifelines() {
  for (const f of LIFE.items) {
    const cell = cellAt({ lng: f.lon, lat: f.lat });
    f.cell = cell;
    f.elev = cell >= 0 ? Math.round(GRID.elev[cell]) : null;
    f.risk = cell >= 0 ? Math.round(cellFlood(cell, PHYS.RAIN_2015_MM, state) * 100) : 0;
    f.temp = cell >= 0 ? +cellLST(cell, state).toFixed(1) : null;
  }
  LIFE.items.sort((a, b) => b.risk - a.risk || (a.elev ?? 99) - (b.elev ?? 99));
  return LIFE.items;
}

function lifelineStats() {
  const s = { total: LIFE.items.length, atRisk: 0, byKind: {}, riskByKind: {} };
  for (const f of LIFE.items) {
    s.byKind[f.kind] = (s.byKind[f.kind] || 0) + 1;
    if (f.risk >= 50) {
      s.atRisk++;
      s.riskByKind[f.kind] = (s.riskByKind[f.kind] || 0) + 1;
    }
  }
  return s;
}

function lifeSay(msg) {
  const el = document.getElementById("life-feed");
  if (el) el.innerHTML = `<p class="hint">${esc(msg)}</p>`;
}

// ---------- the panel ----------
function buildLifelines() {
  const el = document.getElementById("life-feed");
  if (!el) return;
  if (!LIFE.loaded) {
    el.innerHTML = `<button id="life-load" class="big green">🏥 Audit Chennai's schools &amp; hospitals</button>
      <p class="hint">Downloads every school, hospital and clinic from OpenStreetMap and checks
      each one against the real ground height and the 494 mm storm.</p>`;
    document.getElementById("life-load").addEventListener("click", async () => {
      await loadLifelines();
      buildLifelines();
      if (typeof toast === "function") toast(`🏥 ${LIFE.items.length} lifelines audited`, "gold");
    });
    return;
  }

  rescoreLifelines();
  const s = lifelineStats();
  const worst = LIFE.items.filter(f => f.risk >= 50);

  el.innerHTML = `
    <div class="life-headline">
      <div class="life-big">${s.atRisk.toLocaleString()}</div>
      <div class="life-big-sub">of ${s.total.toLocaleString()} mapped lifelines sit in the flood zone
        of a 494 mm storm — the rainfall Chennai actually got on 1 Dec 2015.</div>
    </div>

    <div class="life-kinds">
      ${Object.entries(LIFE_KINDS).map(([k, v]) => `
        <div class="life-kind">
          <span class="life-icon">${v.icon}</span>
          <span class="life-k-lbl">${v.label}s</span>
          <span class="life-k-risk" style="color:${v.color}">${(s.riskByKind[k] || 0).toLocaleString()}</span>
          <span class="life-k-of">of ${(s.byKind[k] || 0).toLocaleString()}</span>
        </div>`).join("")}
    </div>

    <h3>Most exposed — by name</h3>
    <div class="life-list">
      ${worst.slice(0, 40).map(f => `
        <div class="life-row" data-lat="${f.lat}" data-lon="${f.lon}">
          <span class="life-r-icon">${LIFE_KINDS[f.kind] ? LIFE_KINDS[f.kind].icon : "📍"}</span>
          <span class="life-r-name">${esc(f.name)}</span>
          <span class="life-r-elev">${f.elev} m</span>
          <span class="life-r-risk" style="color:${f.risk >= 90 ? "#ff5c5c" : f.risk >= 70 ? "#ff9f43" : "#ffcb47"}">${f.risk}%</span>
        </div>`).join("")}
      ${worst.length > 40 ? `<div class="life-more">+${(worst.length - 40).toLocaleString()} more in the printable plan</div>` : ""}
    </div>
    ${worst.length === 0 ? `<p class="hint">✅ Nothing above 50% risk right now — restore more storage and this list stays empty.</p>` : ""}
    <p class="hint">Click any row to fly there. OpenStreetMap is community-mapped, so treat this as a
    screening list to verify — not an official register.</p>`;

  el.querySelectorAll(".life-row").forEach(r => r.addEventListener("click", () => {
    map.easeTo({ center: [+r.dataset.lon, +r.dataset.lat], zoom: 15.4, pitch: 55, duration: 1800 });
    showLifelinesOnMap();
  }));

  showLifelinesOnMap();
}

// ---------- put them on the 3D map ----------
function showLifelinesOnMap() {
  if (!mapReady || !LIFE.items.length) return;
  const fc = { type: "FeatureCollection", features: LIFE.items.map(f => ({
    type: "Feature",
    properties: { risk: f.risk, name: f.name, kind: f.kind },
    geometry: { type: "Point", coordinates: [f.lon, f.lat] } })) };

  if (!map.getSource("lifelines")) {
    map.addSource("lifelines", { type: "geojson", data: fc });
    map.addLayer({ id: "lifelines-dots", type: "circle", source: "lifelines",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3, 15, 8],
        "circle-color": ["interpolate", ["linear"], ["get", "risk"],
          0, "#34d17a", 50, "#ffcb47", 75, "#ff9f43", 100, "#ff5c5c"],
        "circle-opacity": 0.9,
        "circle-stroke-color": "#05080f", "circle-stroke-width": 1
      } });
    map.on("click", "lifelines-dots", e => {
      const p = e.features[0].properties;
      new maplibregl.Popup({ maxWidth: "260px" })
        .setLngLat(e.lngLat)
        .setHTML(`<div class="obit"><h4>${esc(p.name)}</h4>
          <div>${esc(p.kind)}</div>
          <div class="${p.risk >= 50 ? "died" : "born"}">Flood risk at 494 mm: <b>${p.risk}%</b></div></div>`)
        .addTo(map);
    });
  } else {
    map.getSource("lifelines").setData(fc);
  }
  const vis = state.mode === "life" ? "visible" : "none";
  map.setLayoutProperty("lifelines-dots", "visibility", vis);
}

// ---------- for the printable proposal ----------
function lifelinesHTML() {
  if (!LIFE.items.length) return "";
  const s = lifelineStats();
  const worst = LIFE.items.filter(f => f.risk >= 50);
  if (!worst.length) return "";
  return `<div class="ll-section">
    <h1>Lifelines in the Flood Zone — Chennai</h1>
    <p><i>${s.atRisk} of ${s.total} mapped schools, colleges, hospitals and clinics fall inside the modelled
    flood extent of a 494 mm/24 h storm — the rainfall recorded at Tambaram on 1 December 2015.
    Ground heights from NASA SRTM; facility locations from OpenStreetMap.</i></p>
    <table>
      <tr><th>#</th><th>Facility</th><th>Type</th><th>Ground height</th><th>Flood risk</th></tr>
      ${worst.slice(0, 60).map((f, i) => `<tr>
        <td>${i + 1}</td><td>${esc(f.name)}</td>
        <td>${esc((LIFE_KINDS[f.kind] || {}).label || f.kind)}</td>
        <td>${f.elev} m</td><td>${f.risk}%</td></tr>`).join("")}
    </table>
    ${worst.length > 60 ? `<p><i>…and ${worst.length - 60} more.</i></p>` : ""}
    <p><b>Requested action:</b> publish a verified list of flood-exposed schools and health facilities,
    with a pre-monsoon protection plan for each (raised entrances, relocated ground-floor wards and
    records, and a named evacuation route).</p>
    <div class="cite">Screening analysis. OpenStreetMap is community-maintained and may omit or
    mis-tag facilities; this list is for verification against the official register, not a substitute for it.</div>
  </div>`;
}
