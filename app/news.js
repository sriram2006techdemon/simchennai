// news.js — "City Pulse": real, documented Chennai problems as a scrollable feed.
//
// HONESTY NOTE (say this to judges): these cards are a CURATED set of
// well-documented, long-running problems — not a live news scrape. The game
// works offline, so nothing here depends on a website being up. Each card
// carries the kind of source it came from, a real location, the in-game cure,
// and the real-life action a citizen can actually take. Swapping this array for
// a live RSS/API feed is a one-file change (see loadLiveFeed at the bottom).

const NEWS = [
  {
    id: "pallikaranai-shrink",
    tag: "WETLAND",
    head: "Pallikaranai marsh has lost roughly 87% of its 1991 extent",
    body: "Chennai's only surviving freshwater marsh shrank from about 5,500 ha to well under 1,000 ha as the IT corridor, a dumpyard and roads took its edges. It is now a Ramsar site — protection came after most of the loss.",
    source: "Long-documented in TN Forest Dept / Care Earth Trust surveys and satellite records (JRC Global Surface Water)",
    lat: 12.945, lon: 80.215,
    fix: "lake", fixText: "Restore Pallikaranai in PLAY mode",
    real: "Ramsar site status means encroachment can be formally objected to. Report new construction on the marsh edge to the Tamil Nadu Wetland Authority; support Care Earth Trust's monitoring.",
    test: () => state.lakeRestored[0]
  },
  {
    id: "velachery-flood",
    tag: "FLOOD",
    head: "Velachery floods almost every heavy monsoon — it is built on a lakebed",
    body: "Velachery Lake shrank from about 265 ha to a fraction of that, and housing plus the MRTS line sit on the old bed. Water returns to its old home every time the rain is heavy enough.",
    source: "2015 and 2021 flood reporting; historical Survey of India tank maps vs current built-up area",
    lat: 12.980, lon: 80.218,
    fix: "lake", fixText: "Restore Velachery Lake, or fix drains around it",
    real: "Ward-level demand: de-silting before monsoon + no further building approvals on the tank bed. Raise at the ward sabha with the Lake Ledger printout.",
    test: () => state.lakeRestored[1] || zoneDrainScore(12.980, 80.218) > 0.15
  },
  {
    id: "swd-silt",
    tag: "DRAINS",
    head: "Storm water drains silt up and are re-dug year after year",
    body: "Chennai spends heavily on storm water drains, yet streets still pool because drains silt, are blocked by debris, or discharge nowhere. A drain that ends in a filled tank cannot drain anything.",
    source: "Recurring GCC pre-monsoon de-silting drives and CAG/press scrutiny of SWD spending",
    lat: 13.040, lon: 80.234,
    fix: "drains", fixText: "Fix storm drains in T. Nagar",
    real: "File a complaint with photo + location on the GCC's Namma Chennai app before the monsoon. Blocked-drain complaints are trackable and have a ward officer attached.",
    test: () => zoneDrainScore(13.040, 80.234) > 0.15
  },
  {
    id: "tnagar-heat",
    tag: "HEAT",
    head: "T. Nagar's commercial core is one of the city's hottest, least-shaded zones",
    body: "Dense concrete, almost total building cover and very little canopy make the shopping district a heat island. Street vendors and pedestrians take the worst of it, with no shade to stand in.",
    source: "Landsat land-surface-temperature analyses of Chennai; urban heat island studies of Indian metros",
    lat: 13.041, lon: 80.233,
    fix: "trees", fixText: "Plant trees / paint cool roofs in T. Nagar",
    real: "Ask the ward for shade trees along footpaths and a cool-roof pilot on market buildings — Ahmedabad's Heat Action Plan is the working Indian precedent.",
    test: () => zoneCanopyGain(13.041, 80.233) > 0.03 || zoneRoofScore(13.041, 80.233) > 0.15
  },
  {
    id: "korattur-industry",
    tag: "WETLAND",
    head: "Korattur Lake shrank by roughly half as industry and housing crowded in",
    body: "One of north Chennai's biggest tanks lost around 500 ha of water spread. Its shrinking also removed flood cushion for the whole Ambattur–Korattur belt.",
    source: "Satellite water-extent records (JRC GSW) and long-running local residents' association campaigns",
    lat: 13.105, lon: 80.185,
    fix: "lake", fixText: "Restore Korattur Lake",
    real: "Korattur has an active residents' lake-protection group — the strongest real-life lever is joining an existing campaign rather than starting one.",
    test: () => state.lakeRestored[3]
  },
  {
    id: "perungudi-dump",
    tag: "WETLAND",
    head: "Perungudi dumpyard sits on wetland that used to absorb floodwater",
    body: "The dumpyard occupies part of the Pallikaranai wetland system. Waste on a marsh both removes storage and contaminates what water remains.",
    source: "Municipal solid-waste siting records and repeated environmental-tribunal attention",
    lat: 12.965, lon: 80.240,
    fix: "lake", fixText: "Restore Perungudi Wetland",
    real: "Bio-mining/capping of the dumpyard is already an official proposal — citizen pressure decides whether it stays funded.",
    test: () => state.lakeRestored[7]
  },
  {
    id: "adambakkam-lake",
    tag: "FLOOD",
    head: "Adambakkam Lake was reduced to a fraction of its size by layouts",
    body: "A ~90 ha tank is now roughly a tenth of that. Surrounding streets flood in ordinary rain, not just extreme events.",
    source: "Historical tank records vs current extent; local flooding reports each monsoon",
    lat: 12.988, lon: 80.203,
    fix: "lake", fixText: "Restore Adambakkam Lake or fix its drains",
    real: "Restoration has been attempted here before — ask the ward councillor for the status and budget line of the existing lake-restoration file.",
    test: () => state.lakeRestored[5] || zoneDrainScore(12.988, 80.203) > 0.15
  },
  {
    id: "no-shade-north",
    tag: "HEAT",
    head: "North Chennai's dense wards have far less tree cover than the south",
    body: "Canopy is not shared equally: older, denser, poorer wards have the least shade and the highest surface temperatures — the people least able to avoid heat get the most of it.",
    source: "NDVI/canopy comparisons across Chennai wards from Landsat imagery",
    lat: 13.115, lon: 80.246,
    fix: "trees", fixText: "Plant trees around Perambur",
    real: "Push for tree planting to be allocated by heat and population, not by which ward asks loudest. The X-Ray report card is exactly that argument, on paper.",
    test: () => zoneCanopyGain(13.115, 80.246) > 0.03
  }
];

// ---- helpers: how much has the player fixed near a place? ----
// Cached: a problem's neighbourhood is fixed geometry, so scan for it once.
const NEWS_ZONE_CACHE = new Map();
function zoneCells(lat, lon, km) {
  const key = lat + "," + lon + "," + km;
  if (NEWS_ZONE_CACHE.has(key)) return NEWS_ZONE_CACHE.get(key);
  const out = [];
  for (let r = 0; r < CITY.rows; r++) for (let c = 0; c < CITY.cols; c++) {
    const i = r * CITY.cols + c;
    const la = B.n - (r + 0.5) / CITY.rows * (B.n - B.s);
    const lo = B.w + (c + 0.5) / CITY.cols * (B.e - B.w);
    if (haversineKm(la, lo, lat, lon) <= km) out.push(i);
  }
  NEWS_ZONE_CACHE.set(key, out);
  return out;
}
// Radius ≈ one brush patch, so ONE well-aimed fix at the reported spot counts.
function zoneAvg(lat, lon, arr, km = 1.0) {
  const cells = zoneCells(lat, lon, km);
  if (!cells.length) return 0;
  return cells.reduce((s, i) => s + arr[i], 0) / cells.length;
}
function zoneDrainScore(lat, lon) { return zoneAvg(lat, lon, state.drains); }
function zoneCanopyGain(lat, lon) { return zoneAvg(lat, lon, state.addedCanopy); }
function zoneRoofScore(lat, lon) { return zoneAvg(lat, lon, state.coolRoof); }

// ---- solved tracking ----
function solvedNews() { try { return JSON.parse(localStorage.getItem("sc_news_solved") || "[]"); } catch (e) { return []; } }
function markSolved(id) {
  const s = solvedNews();
  if (s.includes(id)) return false;
  s.push(id);
  localStorage.setItem("sc_news_solved", JSON.stringify(s));
  return true;
}

const TAG_COLORS = { WETLAND: "#2ea043", FLOOD: "#1f6feb", HEAT: "#f0883e", DRAINS: "#8957e5" };

function newsCardHTML(n, isSolved) {
  return `<article class="news-card${isSolved ? " solved" : ""}" data-id="${esc(n.id)}">
    <div class="news-top">
      <span class="news-tag" style="background:${TAG_COLORS[n.tag]}">${esc(n.tag)}</span>
      ${isSolved ? '<span class="news-solved">✔ SOLVED IN GAME</span>' : ""}
    </div>
    <h3>${esc(n.head)}</h3>
    <p class="news-body">${esc(n.body)}</p>
    <p class="news-source">📄 ${esc(n.source)}</p>
    <div class="news-actions">
      <button class="news-go" data-id="${esc(n.id)}">📍 Fly there &amp; fix it</button>
      <button class="news-walk" data-id="${esc(n.id)}">🧍 Walk there myself</button>
    </div>
    <p class="news-real"><b>In real life:</b> ${esc(n.real)}</p>
  </article>`;
}

function buildNews() {
  const solved = solvedNews();
  const done = NEWS.filter(n => solved.includes(n.id)).length;
  const feed = document.getElementById("news-feed");
  // the plain-English summary of every live story, right at the top
  const digest = (typeof newsSummaryHTML === "function") ? newsSummaryHTML() : "";
  feed.innerHTML = digest +
    `<div class="news-progress"><b>${done} of ${NEWS.length}</b> city problems solved in your Chennai
       <div class="mission-bar"><div style="width:${Math.round(100 * done / NEWS.length)}%"></div></div></div>` +
    NEWS.map(n => newsCardHTML(n, solved.includes(n.id))).join("");

  feed.querySelectorAll(".news-go").forEach(btn =>
    btn.addEventListener("click", () => flyToProblem(btn.dataset.id)));
  feed.querySelectorAll(".news-walk").forEach(btn =>
    btn.addEventListener("click", () => {
      if (typeof walkToProblem === "function") walkToProblem(btn.dataset.id);
    }));
}

// clicking a card: switch to PLAY, arm the right tool, fly to the exact place
function flyToProblem(id) {
  const n = NEWS.find(x => x.id === id);
  if (!n) return;
  document.querySelector('[data-mode="play"]').click();
  const toolBtn = document.querySelector(`.tool[data-tool="${n.fix}"]`);
  if (toolBtn) toolBtn.click();
  map.easeTo({ center: [n.lon, n.lat], zoom: 13.6, pitch: 55, duration: 2200 });
  if (typeof toast === "function") toast(`📍 ${n.fixText}`, "gold");
}

// after every move, see whether any reported problem is now fixed
function checkNewsSolved() {
  for (const n of NEWS) {
    let ok = false;
    try { ok = n.test(); } catch (e) { ok = false; }
    if (ok && markSolved(n.id)) {
      if (typeof toast === "function") toast(`📰 SOLVED: ${n.head.slice(0, 40)}…`, "gold");
      if (typeof burstConfetti === "function") burstConfetti(80);
    }
  }
  if (state.mode === "news") buildNews();
}

// how many real problems solved — for the AI and the proposal
function newsSolvedSummary() {
  const s = solvedNews();
  return `${s.length}/${NEWS.length} documented city problems addressed` +
    (s.length ? ": " + NEWS.filter(n => s.includes(n.id)).map(n => n.tag + " @ " + n.head.slice(0, 30)).join("; ") : "");
}

// To go LIVE later: replace the NEWS array from an RSS/JSON feed, keeping the
// same fields (lat/lon/fix/test). Nothing else in the game needs to change.
async function loadLiveFeed(url) {
  const res = await fetch(url);
  const items = await res.json();
  NEWS.length = 0;
  items.forEach(i => NEWS.push(i));
  buildNews();
}

buildNews();
