// actionplan.js — turn today's real news into a plan for the government.
//
// The chain, end to end:
//   a real headline  →  the place it happened  →  what our model measures there
//   →  the cheapest fix that works  →  a specific, costed demand a citizen can file
//
// Nothing here is invented. The headline is real (Google News). The grade and
// flood figures come from the same physics the game runs on real NASA
// elevation. The cost comes from the same numbers the game charges you.

// Places the news actually names, and where they are.
const PLACES = [
  { k: ["velachery"],                 name: "Velachery",        lat: 12.976, lon: 80.221 },
  { k: ["pallikaranai", "marsh"],     name: "Pallikaranai",     lat: 12.945, lon: 80.215 },
  { k: ["perungudi"],                 name: "Perungudi",        lat: 12.965, lon: 80.240 },
  { k: ["korattur"],                  name: "Korattur",         lat: 13.105, lon: 80.185 },
  { k: ["ambattur"],                  name: "Ambattur",         lat: 13.114, lon: 80.162 },
  { k: ["porur"],                     name: "Porur",            lat: 13.038, lon: 80.156 },
  { k: ["adyar"],                     name: "Adyar",            lat: 13.006, lon: 80.257 },
  { k: ["mylapore"],                  name: "Mylapore",         lat: 13.034, lon: 80.269 },
  { k: ["guindy"],                    name: "Guindy",           lat: 13.010, lon: 80.213 },
  { k: ["t nagar", "t. nagar", "thyagaraya"], name: "T. Nagar", lat: 13.041, lon: 80.233 },
  { k: ["anna nagar"],                name: "Anna Nagar",       lat: 13.085, lon: 80.210 },
  { k: ["perambur"],                  name: "Perambur",         lat: 13.115, lon: 80.246 },
  { k: ["tambaram"],                  name: "Tambaram",         lat: 12.925, lon: 80.127 },
  { k: ["ennore"],                    name: "Ennore",           lat: 13.212, lon: 80.324 },
  { k: ["cooum"],                     name: "Cooum river belt", lat: 13.070, lon: 80.240 },
  { k: ["adambakkam"],                name: "Adambakkam",       lat: 12.988, lon: 80.203 }
];

// What each kind of story demands, in the government's own vocabulary.
const DEMANDS = {
  DRAINS: {
    fix: "drains",
    ask: "Pre-monsoon de-silting with published before/after photos, and a survey of which drains actually have an outfall.",
    who: "Ward Engineer, Storm Water Drain Dept., Greater Chennai Corporation",
    how: "File on the Namma Chennai app with a photo and the exact location; quote the ward number."
  },
  FLOOD: {
    fix: "lake",
    ask: "Restore the nearest tank/lake to its recorded extent and stop further approvals on the lakebed.",
    who: "Water Resources Dept. (WRD) + Ward Councillor",
    how: "Raise at the ward sabha with the Lake Ledger printout; copy to WRD."
  },
  WETLAND: {
    fix: "lake",
    ask: "Notify and physically demarcate the wetland boundary, and act on encroachment already recorded.",
    who: "Tamil Nadu Wetland Authority + Forest Dept.",
    how: "Written objection citing the Ramsar/wetland notification; join the local lake-protection group."
  },
  HEAT: {
    fix: "trees",
    ask: "Shade trees along footpaths in the hottest, most-walked streets, plus a cool-roof pilot on public buildings.",
    who: "Ward Councillor + GCC Parks Dept.",
    how: "Ward sabha proposal; cite Ahmedabad's Heat Action Plan as the working Indian precedent."
  },
  CYCLONE: {
    fix: "drains",
    ask: "Publish the ward's flood-vulnerable street list and shelter map before the northeast monsoon.",
    who: "GCC Disaster Management + Ward Councillor",
    how: "RTI or ward sabha request for the existing vulnerability list."
  }
};

// The one-click cost of the recommended fix, using the game's own pricing.
function fixCost(kind) {
  if (kind === "drains") return 9 * PHYS.COST_DRAIN_PER_CELL;
  if (kind === "trees")  return 9 * CELL_AREA_HA * 0.10 * PHYS.COST_TREES_PER_HA;
  if (kind === "roofs")  return 4.5 * PHYS.COST_ROOF_PER_CELL;
  return null; // a lake is priced per lake, handled separately
}

function nearestLakeTo(lat, lon) {
  let best = null, bd = Infinity;
  LAKES.forEach((lk, i) => {
    const d = haversineKm(lat, lon, lk.lat, lk.lon);
    if (d < bd) { bd = d; best = { lake: lk, idx: i, km: d }; }
  });
  return best;
}

// ---------- analyse one headline ----------
function analyseStory(n) {
  const t = (n.title || "").toLowerCase();
  const place = PLACES.find(p => p.k.some(k => t.includes(k)));
  const kind = n.tag || "FLOOD";
  const d = DEMANDS[kind] || DEMANDS.FLOOD;

  const out = {
    headline: n.title, source: n.source, link: n.link, tag: kind,
    place: place ? place.name : "Chennai (city-wide)",
    lat: place ? place.lat : 13.04, lon: place ? place.lon : 80.21,
    ask: d.ask, who: d.who, how: d.how, fix: d.fix,
    located: !!place
  };

  // Grade the ACTUAL place in the news, not the nearest preset area —
  // borrowing a neighbour's grade produced contradictions like
  // "grade A" next to "100% flood risk".
  if (place && typeof xrayStats === "function") {
    const s = xrayStats({ name: "news:" + place.name, lat: place.lat, lon: place.lon });
    out.grade = s.grade; out.heatScore = s.heatScore; out.floodScore = s.floodScore;
    out.canopy = s.canopyPct; out.pop = s.pop;
  }
  const cell = cellAt({ lng: out.lon, lat: out.lat });
  if (cell >= 0) {
    out.elevation = Math.round(GRID.elev[cell]);
    out.floodRisk = Math.round(cellFlood(cell, PHYS.RAIN_2015_MM, state) * 100);
    out.temp = +cellLST(cell, state).toFixed(1);
  }
  // cost the recommendation
  if (out.fix === "lake") {
    const nl = nearestLakeTo(out.lat, out.lon);
    if (nl) {
      const ha = nl.lake.a1991 - nl.lake.a2025;
      out.costCr = +(ha * PHYS.COST_LAKE_PER_HA / 1e7).toFixed(2);
      out.fixDetail = `Restore ${nl.lake.name} (${nl.km.toFixed(1)} km away): +${Math.round(ha)} ha, ` +
                      `${(ha * 10000 * PHYS.LAKE_DEPTH_M / 1e6).toFixed(1)} million m³ of storage`;
    }
  } else {
    const c = fixCost(out.fix);
    if (c) out.costCr = +(c / 1e7).toFixed(2);
    out.fixDetail = out.fix === "drains" ? "De-silt and re-grade drains over ~1.5 km² of streets"
                  : out.fix === "trees"  ? "Plant ~15 ha of canopy (+10% cover) on the hottest streets"
                  : "Paint roofs over ~1.5 km²";
  }
  return out;
}

// ---------- what has the government PROMISED about this place? ----------
// Putting the announcement next to the measurement is the whole accountability
// argument: "you said you'd fix it — here is what the satellite still shows."
function govtPromisesFor(placeName) {
  const govt = (typeof LIVE !== "undefined" && LIVE.govt) ? LIVE.govt : [];
  if (!govt.length) return [];
  if (placeName === "Chennai (city-wide)") return govt.slice(0, 2);
  const p = PLACES.find(x => x.name === placeName);
  const keys = p ? p.k : [placeName.toLowerCase()];
  return govt.filter(g => keys.some(k => (g.title || "").toLowerCase().includes(k))).slice(0, 3);
}

// ---------- who is accountable, and what have they announced? ----------
// Only public bodies and office-holders acting in their official capacity, only
// what published news reports, always with the source shown. No private people.
const OFFICES = [
  { id: "cm",   name: "Chief Minister's Office",              k: ["chief minister", "stalin", "cmo"] },
  { id: "wrd",  name: "Water Resources Dept. (WRD)",          k: ["water resources", "wrd"] },
  { id: "gcc",  name: "Greater Chennai Corporation",          k: ["chennai corporation", "greater chennai", "gcc", "civic body", "commissioner"] },
  { id: "min",  name: "State Ministers (works & municipal)",  k: ["minister"] },
  { id: "cmwss",name: "Metrowater / CMWSSB",                  k: ["metrowater", "cmwssb", "water board"] },
  { id: "cmda", name: "CMDA / planning authority",            k: ["cmda", "planning authority", "master plan"] },
  { id: "pwd",  name: "Public Works Dept.",                   k: ["public works", "pwd", "highways"] },
];

function officialsTracker() {
  const govt = (typeof LIVE !== "undefined" && LIVE.govt) ? LIVE.govt : [];
  const rows = OFFICES.map(o => {
    const hits = govt.filter(g => o.k.some(k => (g.title || "").toLowerCase().includes(k)));
    // does any announcement name a place our model measures as high risk?
    const places = new Set();
    let riskiest = null;
    hits.forEach(h => {
      const p = PLACES.find(pl => pl.k.some(k => (h.title || "").toLowerCase().includes(k)));
      if (!p) return;
      places.add(p.name);
      const cell = cellAt({ lng: p.lon, lat: p.lat });
      const risk = cell >= 0 ? Math.round(cellFlood(cell, PHYS.RAIN_2015_MM, state) * 100) : 0;
      if (!riskiest || risk > riskiest.risk) riskiest = { place: p.name, risk };
    });
    return { ...o, count: hits.length, items: hits.slice(0, 3), places: [...places], riskiest };
  }).filter(r => r.count > 0).sort((a, b) => b.count - a.count);
  return rows;
}

function officialsHTML() {
  const rows = officialsTracker();
  if (!rows.length) return `<p class="hint">No official announcements found in the last 60 days.
    Start the project server so the game can read them.</p>`;
  return `<div class="of-note">Built only from published news about official bodies acting in their
    official capacity. Every line links to its source. Use it to ask for status — not to accuse.</div>` +
    rows.map(r => `
      <div class="of-card">
        <div class="of-top"><span class="of-name">${esc(r.name)}</span>
          <span class="of-count">${r.count} announcement${r.count === 1 ? "" : "s"}</span></div>
        ${r.items.map(i => `<div class="of-item">🏛 “${esc(i.title)}” <i>— ${esc(i.source || "")}</i></div>`).join("")}
        ${r.places.length ? `<div class="of-places">Places named: <b>${r.places.map(esc).join(", ")}</b></div>` : ""}
        ${r.riskiest && r.riskiest.risk >= 50
          ? `<div class="of-gap">⚠ Our model still measures <b>${r.riskiest.risk}% flood risk</b> at
             ${esc(r.riskiest.place)} under a 494 mm storm. Ask for the completion date and the
             measured result.</div>` : ""}
      </div>`).join("");
}

// ---------- analyse everything ----------
function analyseAllNews() {
  const items = (typeof LIVE !== "undefined" && LIVE.items.length) ? LIVE.items : [];
  const analysed = items.map(analyseStory);
  // group by place so the plan reads like a plan, not a list of clippings
  const byPlace = new Map();
  for (const a of analysed) {
    if (!byPlace.has(a.place)) byPlace.set(a.place, { place: a.place, lat: a.lat, lon: a.lon, stories: [], tags: new Set() });
    const g = byPlace.get(a.place);
    g.stories.push(a);
    g.tags.add(a.tag);
    g.grade = a.grade || g.grade;
    g.floodRisk = a.floodRisk != null ? a.floodRisk : g.floodRisk;
    g.elevation = a.elevation != null ? a.elevation : g.elevation;
    g.temp = a.temp != null ? a.temp : g.temp;
    g.pop = a.pop || g.pop;
    g.costCr = a.costCr || g.costCr;
    g.fixDetail = a.fixDetail || g.fixDetail;
    g.ask = a.ask || g.ask; g.who = a.who || g.who; g.how = a.how || g.how;
  }
  // Named places first (they're the actionable ones), then by how often the
  // news reports them, then by measured risk. City-wide stories go last.
  const cityWide = g => g.place === "Chennai (city-wide)" ? 1 : 0;
  return [...byPlace.values()].sort((a, b) =>
    (cityWide(a) - cityWide(b)) ||
    (b.stories.length - a.stories.length) ||
    ((b.floodRisk || 0) - (a.floodRisk || 0)));
}

// ---------- a plain-English summary of everything the news says today ----------
function newsSummaryHTML() {
  const items = (typeof LIVE !== "undefined" && LIVE.items) ? LIVE.items : [];
  const govt = (typeof LIVE !== "undefined" && LIVE.govt) ? LIVE.govt : [];
  if (!items.length) return "";

  // count hazards
  const byTag = {};
  items.forEach(i => byTag[i.tag] = (byTag[i.tag] || 0) + 1);
  const tagOrder = Object.entries(byTag).sort((a, b) => b[1] - a[1]);
  const WORD = { FLOOD: "flooding", DRAINS: "drains", HEAT: "heat", WETLAND: "lakes and wetlands", CYCLONE: "storms" };

  // count places
  const placeCount = {};
  items.forEach(i => {
    const p = PLACES.find(x => x.k.some(k => (i.title || "").toLowerCase().includes(k)));
    if (p) placeCount[p.name] = (placeCount[p.name] || 0) + 1;
  });
  const topPlaces = Object.entries(placeCount).sort((a, b) => b[1] - a[1]).slice(0, 3);

  // newest story date
  const newest = items[0] ? timeAgoShort(items[0].date) : "";
  const d = (typeof drainStats === "function" && DRAIN.segments.length) ? drainStats() : null;

  const lines = [];
  lines.push(`In the last 60 days, <b>${items.length} news reports</b> covered natural hazards in Chennai${newest ? `, the most recent <b>${newest}</b>` : ""}.`);
  lines.push(`Most were about <b>${tagOrder.slice(0, 2).map(([t]) => WORD[t] || t.toLowerCase()).join("</b> and <b>")}</b>` +
    (tagOrder.length > 2 ? `, with ${tagOrder.slice(2).map(([t, c]) => `${c} on ${WORD[t] || t.toLowerCase()}`).join(", ")}.` : "."));
  if (topPlaces.length) {
    lines.push(`The places named most often were <b>${topPlaces.map(([p, c]) => `${p} (${c})`).join(", ")}</b>.`);
    const worst = topPlaces.map(([p]) => PLACES.find(x => x.name === p)).filter(Boolean)
      .map(p => { const c = cellAt({ lng: p.lon, lat: p.lat });
                  return { name: p.name, risk: c >= 0 ? Math.round(cellFlood(c, PHYS.RAIN_2015_MM, state) * 100) : 0,
                           elev: c >= 0 ? Math.round(GRID.elev[c]) : null }; })
      .sort((a, b) => b.risk - a.risk)[0];
    if (worst && worst.risk >= 50)
      lines.push(`Our model agrees with the reporting: <b>${worst.name}</b> sits at just <b>${worst.elev} m</b> above sea level and reaches <b>${worst.risk}% flood risk</b> in a 494 mm storm.`);
  }
  if (d) lines.push(`Across ${d.total.toLocaleString()} drain segments mapped under Chennai's main roads, <b>${Math.round(100 * d.stuck / d.total)}%</b> have almost no slope — water has nowhere to go, so de-silting alone cannot fix them.`);
  lines.push(govt.length
    ? `Government bodies announced <b>${govt.length} actions</b> in the same period. The plan below asks for their status, cost and completion date.`
    : `No official announcements were found in this period.`);

  // a small bar chart so the balance of topics is visible at a glance
  const bars = tagOrder.map(([tag, n]) => `
    <div class="ns-bar">
      <span class="ns-bar-lbl">${esc(tag)}</span>
      <span class="ns-bar-track"><i style="width:${Math.round(100 * n / items.length)}%;
        background:${(typeof TAG_COLOR !== "undefined" && TAG_COLOR[tag]) || "#22c8ff"}"></i></span>
      <span class="ns-bar-n">${n}</span>
    </div>`).join("");

  return `<div class="ns-box">
    <div class="ns-head">📋 What the news says today — summary</div>
    <div class="ns-bars">${bars}</div>
    ${lines.map(l => `<p>${l}</p>`).join("")}
  </div>`;
}
function timeAgoShort(dateStr) {
  const t = Date.parse(dateStr);
  if (isNaN(t)) return "";
  const h = Math.round((Date.now() - t) / 3600000);
  return h < 24 ? h + " hours ago" : Math.round(h / 24) + " days ago";
}

// ---------- render the panel ----------
function buildActionPlan() {
  const groups = analyseAllNews();
  const el = document.getElementById("action-feed");
  if (!el) return;
  if (!groups.length) {
    el.innerHTML = `<p class="hint">No live stories yet. Start the project server
      (<code>python server.py</code>) so the game can read today's Chennai news.</p>`;
    return;
  }
  const located = groups.filter(g => g.place !== "Chennai (city-wide)");
  const dstats = (typeof drainStats === "function" && DRAIN.segments.length) ? drainStats() : null;

  const officialsBox = document.getElementById("officials-feed");
  if (officialsBox) officialsBox.innerHTML = officialsHTML();

  el.innerHTML = newsSummaryHTML() + `
    <div class="ap-summary">
      <b>${groups.reduce((s, g) => s + g.stories.length, 0)} real stories</b> analysed ·
      <b>${located.length}</b> pinned to a named place ·
      ${dstats ? `<b>${Math.round(100 * dstats.stuck / dstats.total)}%</b> of mapped drains have nowhere to drain` : ""}
    </div>` +
    groups.slice(0, 12).map((g, i) => `
      <article class="ap-card">
        <div class="ap-top">
          <span class="ap-rank">${i + 1}</span>
          <span class="ap-place">${esc(g.place)}</span>
          ${g.grade ? `<span class="ap-grade" style="background:${XRAY_GRADE_COLORS[g.grade]}">${g.grade}</span>` : ""}
        </div>
        <div class="ap-evidence">
          <div class="ap-lbl">What the news says</div>
          ${g.stories.slice(0, 3).map(s =>
            `<div class="ap-story">“${esc(s.headline)}” <i>— ${esc(s.source || "")}</i></div>`).join("")}
          ${g.stories.length > 3 ? `<div class="ap-more">+${g.stories.length - 3} more stories</div>` : ""}
        </div>
        <div class="ap-evidence">
          <div class="ap-lbl">What the satellite data says</div>
          <div class="ap-facts">
            ${g.elevation != null ? `Ground height <b>${g.elevation} m</b>` : ""}
            ${g.floodRisk != null ? ` · Flood risk at 494 mm <b>${g.floodRisk}%</b>` : ""}
            ${g.temp != null ? ` · Surface <b>${g.temp}°C</b>` : ""}
            ${g.pop ? ` · <b>${g.pop.toLocaleString()}</b> residents` : ""}
          </div>
        </div>
        ${(() => {
          const promises = govtPromisesFor(g.place);
          if (!promises.length) return `<div class="ap-evidence ap-nogov">
            <div class="ap-lbl">What the government has announced</div>
            <div class="ap-story ap-none">No announcement found for this place in the last 60 days.</div></div>`;
          return `<div class="ap-evidence ap-gov">
            <div class="ap-lbl">What the government has announced</div>
            ${promises.map(p => `<div class="ap-story">🏛 “${esc(p.title)}” <i>— ${esc(p.source || "")}</i></div>`).join("")}
            <div class="ap-check">Ask for the status, cost and completion date of this work.</div></div>`;
        })()}
        <div class="ap-ask">
          <div class="ap-lbl">The ask</div>
          <div>${esc(g.ask || "")}</div>
          ${g.fixDetail ? `<div class="ap-fix">Modelled fix: ${esc(g.fixDetail)}${g.costCr ? ` — <b>₹${g.costCr} cr</b>` : ""}</div>` : ""}
          <div class="ap-who"><b>To:</b> ${esc(g.who || "")}</div>
          <div class="ap-how"><b>How:</b> ${esc(g.how || "")}</div>
        </div>
        <button class="ap-go" data-lat="${g.lat}" data-lon="${g.lon}" data-fix="${esc(g.stories[0].fix)}">
          📍 Go fix this in the game
        </button>
      </article>`).join("");

  el.querySelectorAll(".ap-go").forEach(b => b.addEventListener("click", () => {
    document.querySelector('[data-mode="play"]').click();
    const tb = document.querySelector(`.tool[data-tool="${b.dataset.fix}"]`);
    if (tb) tb.click();
    map.easeTo({ center: [+b.dataset.lon, +b.dataset.lat], zoom: 13.6, pitch: 55, duration: 2000 });
    if (typeof toast === "function") toast("📍 Flying to " + b.previousElementSibling.textContent.trim().slice(0, 30));
  }));
}

// ---------- the printable government plan ----------
function actionPlanHTML() {
  const groups = analyseAllNews().slice(0, 8);
  if (!groups.length) return "";
  const dstats = (typeof drainStats === "function" && DRAIN.segments.length) ? drainStats() : null;
  const today = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  return `
    <div class="ap-section">
    <h1>Evidence-Based Action Plan — Chennai</h1>
    <p><i>Compiled ${today} from ${groups.reduce((s,g)=>s+g.stories.length,0)} news reports published in the last 60 days,
    cross-checked against NASA elevation data and OpenStreetMap. Generated by SimChennai.</i></p>
    ${dstats ? `<p><b>City-wide finding:</b> of ${dstats.total.toLocaleString()} storm-drain segments mapped along
    Chennai's main roads, <b>${Math.round(100*dstats.stuck/dstats.total)}%</b> have a gradient below 1-in-2000 —
    effectively nowhere for water to flow. De-silting alone cannot fix these; they need storage upstream.</p>` : ""}
    <h2>Priority locations, ranked by how often they appear in the news</h2>
    <table>
      <tr><th>#</th><th>Place</th><th>Reported</th><th>Measured</th><th>Recommended action</th><th>Est. cost</th></tr>
      ${groups.map((g, i) => `<tr>
        <td>${i + 1}</td>
        <td><b>${esc(g.place)}</b>${g.grade ? ` (grade ${g.grade})` : ""}</td>
        <td>${g.stories.length} ${g.stories.length === 1 ? "story" : "stories"}</td>
        <td>${g.elevation != null ? g.elevation + " m" : "—"}${g.floodRisk != null ? `, ${g.floodRisk}% flood risk` : ""}</td>
        <td>${esc(g.ask || "")}</td>
        <td>${g.costCr ? "₹" + g.costCr + " cr" : "—"}</td>
      </tr>`).join("")}
    </table>
    ${(() => {
      const govt = (typeof LIVE !== "undefined" && LIVE.govt) ? LIVE.govt : [];
      if (!govt.length) return "";
      return `<h2>Announcements already on record (for status follow-up)</h2>
        <table><tr><th>Announcement</th><th>Source</th></tr>
        ${govt.slice(0, 10).map(p => `<tr><td>${esc(p.title)}</td><td>${esc(p.source || "")}</td></tr>`).join("")}
        </table>
        <p style="font-size:10.5px"><i>These works were publicly announced. This proposal asks for their
        current status, sanctioned cost and completion date, measured against the flood-risk figures above.</i></p>`;
    })()}
    <h2>Sources</h2>
    <ol style="font-size:10px">
      ${groups.flatMap(g => g.stories.slice(0, 2)).map(s =>
        `<li>${esc(s.headline)} — ${esc(s.source || "")}</li>`).join("")}
    </ol>
    <div class="cite">Method: headlines from Google News (Chennai + hazard keywords, 60-day window), matched to
    named locations. Ground heights from NASA SRTM via Open-Elevation. Street network and buildings from
    OpenStreetMap. Flood risk modelled at 494 mm/24 h (IMD, Tambaram, 1 Dec 2015). Costs use published unit
    rates. Screening-level analysis for prioritisation, not engineering design.</div>
    </div>`;
}
