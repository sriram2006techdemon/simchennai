// ai.js — the AI City Planner.
// Design rule: the AI NEVER invents numbers. We compute the facts from the
// live map first, hand them to the language model, and if no model is
// reachable we answer from the same facts with plain templates.
// So the chatbot works with Ollama (free, local), any free-tier cloud API,
// or NO internet and NO AI at all. It cannot break the demo.

// ---------- real place names, so advice sounds like Chennai, not coordinates ----------
const AREAS = [
  { name: "T. Nagar", lat: 13.040, lon: 80.234 },
  { name: "Anna Nagar", lat: 13.085, lon: 80.210 },
  { name: "Velachery", lat: 12.976, lon: 80.221 },
  { name: "Adyar", lat: 13.006, lon: 80.257 },
  { name: "Guindy", lat: 13.010, lon: 80.213 },
  { name: "Ambattur", lat: 13.114, lon: 80.162 },
  { name: "Perambur", lat: 13.115, lon: 80.246 },
  { name: "Mylapore", lat: 13.034, lon: 80.269 },
  { name: "Kodambakkam", lat: 13.052, lon: 80.225 },
  { name: "Porur", lat: 13.038, lon: 80.156 }
];
function nearestArea(lat, lon) {
  let best = AREAS[0], bd = 1e9;
  for (const a of AREAS) {
    const d = haversineKm(lat, lon, a.lat, a.lon);
    if (d < bd) { bd = d; best = a; }
  }
  return best.name;
}
function cellLatLon(i) {
  const r = Math.floor(i / CITY.cols), c = i % CITY.cols;
  return [B.n - (r + 0.5) / CITY.rows * (B.n - B.s), B.w + (c + 0.5) / CITY.cols * (B.e - B.w)];
}

// ---------- the deterministic recommendation engine (pure math, no AI) ----------
function bestTreeSpot() {
  let bi = -1, bs = -1;
  for (let i = 0; i < N; i++) {
    if (state.addedCanopy[i] >= 0.3) continue; // already well planted
    const s = GRID.pop[i] * Math.max(0, cellLST(i, state) - 32);
    if (s > bs) { bs = s; bi = i; }
  }
  const [lat, lon] = cellLatLon(bi);
  return { area: nearestArea(lat, lon), lst: cellLST(bi, state).toFixed(1), pop: GRID.pop[bi] };
}
function bestRoofSpot() {
  let bi = -1, bs = -1;
  for (let i = 0; i < N; i++) {
    if (state.coolRoof[i] >= 0.5) continue;
    const s = GRID.builtup[i] * GRID.pop[i] * Math.max(0, cellLST(i, state) - 32);
    if (s > bs) { bs = s; bi = i; }
  }
  const [lat, lon] = cellLatLon(bi);
  return { area: nearestArea(lat, lon), lst: cellLST(bi, state).toFixed(1) };
}
function bestLakePick() {
  // biggest storage among lakes the player can AFFORD; else the cheapest one
  let bi = -1, bs = -1, cheapI = -1, cheapCost = Infinity;
  LAKES.forEach((lk, i) => {
    if (state.lakeRestored[i]) return;
    const ha = lk.a1991 - lk.a2025;
    const cost = ha * PHYS.COST_LAKE_PER_HA;
    if (cost < cheapCost) { cheapCost = cost; cheapI = i; }
    if (cost <= state.budget && ha > bs) { bs = ha; bi = i; }
  });
  const pick = bi >= 0 ? bi : cheapI;
  if (pick < 0) return null;
  const lk = LAKES[pick];
  const ha = lk.a1991 - lk.a2025;
  const note = bi >= 0 ? "" : " (over budget — save up or pick smaller moves)";
  return { name: lk.name, ha: Math.round(ha), crores: (ha * PHYS.COST_LAKE_PER_HA / 1e7).toFixed(1),
           storageMm3: (ha * 10000 * PHYS.LAKE_DEPTH_M / 1e6).toFixed(1), note };
}

// One honest snapshot of the whole game, handed to the LLM (and to the fallback).
function cityFacts() {
  const s = updateScores();
  const lake = bestLakePick();
  const tree = bestTreeSpot(), roof = bestRoofSpot();
  return {
    city: "Chennai", mode: state.mode,
    budget_left_crores: +(state.budget / 1e7).toFixed(2),
    people_on_cooler_streets: s.cooled,
    buildings_saved_from_flood: s.dry,
    city_score: s.score,
    lakes_restored: LAKES.filter((_, i) => state.lakeRestored[i]).map(l => l.name),
    // costs COMPUTED from the same formulas the game charges — can never drift
    best_tree_move: `plant near ${tree.area} (surface temp ${tree.lst}°C) — ₹${(9 * CELL_AREA_HA * 0.10 * PHYS.COST_TREES_PER_HA / 1e7).toFixed(2)} cr per ~${Math.round(9 * CELL_AREA_HA * 0.10)} ha patch, cools ~0.4°C`,
    best_roof_move: `paint roofs white near ${roof.area} (surface temp ${roof.lst}°C) — ₹${(4.5 * PHYS.COST_ROOF_PER_CELL / 1e7).toFixed(2)} cr per ~${(9 * CELL_AREA_HA / 100).toFixed(1)} km² patch, cools ~0.75°C`,
    best_lake_move: lake ? `restore ${lake.name}: +${lake.ha} ha, ${lake.storageMm3} million m³ storage, ₹${lake.crores} cr${lake.note}` : "all lakes already restored",
    // the X-Ray report card's worst-graded area (guarded: xray.js loads after us)
    ward_needing_help_most: (typeof xrayWorstSummary === "function") ? xrayWorstSummary() : "n/a",
    drains_move: `fix storm drains: ₹${(9 * PHYS.COST_DRAIN_PER_CELL / 1e7).toFixed(2)} cr per ~1.5 km² of streets, cuts local street flooding — cheapest flood fix per rupee`,
    real_problems_status: (typeof newsSolvedSummary === "function") ? newsSolvedSummary() : "n/a",
    todays_real_headlines: (typeof liveNewsSummary === "function") ? liveNewsSummary() : "n/a",
    physics: "trees −0.4°C per +10% canopy (Ziter 2019); cool roofs −1.5°C full (Akbari 2009); lake stores area×1.5m; storm reference 494mm (IMD 1 Dec 2015)"
  };
}

// ---------- talking to a model: Ollama by default, any OpenAI-style API optionally ----------
const AI_CFG = {
  get url() { return localStorage.getItem("ai_url") || "http://localhost:11434/v1/chat/completions"; },
  get model() { return localStorage.getItem("ai_model") || "phi3"; }, // smallest = fastest chat
  get key() { return localStorage.getItem("ai_key") || ""; }
};

function urlHost(u) { try { return new URL(u).hostname; } catch (e) { return ""; } }

async function callChat(model, question, signal) {
  const facts = JSON.stringify(cityFacts());
  const headers = { "Content-Type": "application/json" };
  // Send the API key ONLY to the host it was saved for — never to a URL the
  // user pasted later (that would silently leak the key to a stranger's server).
  const keyHost = localStorage.getItem("ai_key_host") || "";
  if (AI_CFG.key && (!keyHost || urlHost(AI_CFG.url) === keyHost))
    headers["Authorization"] = "Bearer " + AI_CFG.key;
  const res = await fetch(AI_CFG.url, {
    method: "POST", headers, signal,
    body: JSON.stringify({
      model, stream: false,
      messages: [
        { role: "system", content:
          "You are the SimChennai City Planner. Answer ONLY from these live game facts, never invent numbers: " +
          facts + " Reply in the user's language (English or Tamil). Max 100 words. Be concrete: name the place, the cost, the effect." },
        { role: "user", content: question }
      ]
    })
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const j = await res.json();
  // never trust the reply shape — a proxy can return anything with HTTP 200
  const content = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
  if (!content) throw new Error("unexpected reply shape from AI endpoint");
  return content.trim();
}

async function askLLM(question) {
  // 60 s: a local model loads into RAM on first use, then answers in seconds
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    return await callChat(AI_CFG.model, question, ctrl.signal);
  } catch (e) {
    // Self-heal: if this is local Ollama and the model name was wrong (404),
    // ask Ollama what it actually has and retry with the SMALLEST (= fastest).
    // Strict host check — a cloud URL that merely contains "11434" must not match.
    const h = urlHost(AI_CFG.url);
    if (String(e.message).includes("404") && (h === "localhost" || h === "127.0.0.1")) {
      const tags = await fetch("http://localhost:11434/api/tags", { signal: ctrl.signal }).then(r => r.json());
      const smallest = (tags.models || []).sort((a, b) => a.size - b.size)[0];
      if (smallest) {
        localStorage.setItem("ai_model", smallest.name); // remember for next time
        return await callChat(smallest.name, question, ctrl.signal);
      }
    }
    throw e;
  } finally { clearTimeout(timer); }
}

// ---------- the always-works fallback (pure templates over the same facts) ----------
function answerLocally(q) {
  const f = cityFacts(), s = q.toLowerCase();
  if (s.includes("tree") || s.includes("மரம்")) return `🌳 Best tree move: ${f.best_tree_move}.`;
  if (s.includes("roof") || s.includes("கூரை")) return `🏠 Best roof move: ${f.best_roof_move}.`;
  if (s.includes("drain") || s.includes("street") || s.includes("கால்வா"))
    return `🕳 ${f.drains_move}.`;
  if (s.includes("today") || s.includes("headline") || s.includes("happening"))
    return `📡 Chennai right now — ${f.todays_real_headlines}`;
  if (s.includes("news") || s.includes("problem") || s.includes("real"))
    return `📰 ${f.real_problems_status}. Open NEWS mode to fly to the next one.`;
  if (s.includes("lake") || s.includes("flood") || s.includes("ஏரி") || s.includes("வெள்ள"))
    return `💧 Best lake move: ${f.best_lake_move}. Cheaper alternative: ${f.drains_move}.`;
  if (s.includes("budget") || s.includes("money") || s.includes("cost"))
    return `💰 You have ₹${f.budget_left_crores} cr left. Cheapest cooling per rupee: cool roofs. Biggest flood value: ${f.best_lake_move}.`;
  if (s.includes("score")) return `🏆 City score ${f.city_score.toLocaleString()}: ${f.people_on_cooler_streets.toLocaleString()} people on cooler streets, ${f.buildings_saved_from_flood.toLocaleString()} buildings out of flood risk. Spend less to raise the thrift multiplier.`;
  if (s.includes("worst") || s.includes("first") || s.includes("help") || s.includes("priority") || s.includes("ward"))
    return `🩻 Report card says the area needing help most is ${f.ward_needing_help_most}. Open X-RAY mode for the full ranked list.`;
  if (s.includes("hot") || s.includes("heat") || s.includes("வெப்ப"))
    return `🌡 Hottest high-population zone right now: ${f.best_tree_move.split("(")[0].replace("plant near ", "")}. Trees or white roofs there help the most people fastest.`;
  return `Right now: ₹${f.budget_left_crores} cr left, ${f.people_on_cooler_streets.toLocaleString()} people cooled, ${f.buildings_saved_from_flood.toLocaleString()} buildings saved.\n🌳 ${f.best_tree_move}\n💧 ${f.best_lake_move}\nAsk me about trees, roofs, lakes, budget or score.`;
}

// ---------- chat UI ----------
function aiPost(text, cls) {
  const box = document.getElementById("ai-msgs");
  const div = document.createElement("div");
  div.className = "ai-msg " + cls;
  div.textContent = text;
  box.appendChild(div); box.scrollTop = box.scrollHeight;
  return div;
}
let aiBusy = false; // one question at a time — no stacked "thinking…" bubbles
async function aiAsk(question) {
  if (!question.trim() || aiBusy) return;
  aiBusy = true;
  aiPost(question, "user");
  const wait = aiPost("thinking…", "bot thinking");
  let reply, note = "";
  try { reply = await askLLM(question); }
  catch (e) {
    reply = answerLocally(question);
    note = "\n(offline planner — " + String(e.message || e).slice(0, 60) + ")";
  }
  wait.remove();
  aiPost(reply + note, "bot");
  aiBusy = false;
}
document.getElementById("ai-send").addEventListener("click", () => {
  const inp = document.getElementById("ai-input");
  aiAsk(inp.value); inp.value = "";
});
document.getElementById("ai-input").addEventListener("keydown", e => {
  if (e.key === "Enter") { aiAsk(e.target.value); e.target.value = ""; }
});
document.getElementById("ai-suggest").addEventListener("click", () =>
  aiAsk("What is my single best next move and why?"));
document.getElementById("ai-config-btn").addEventListener("click", () =>
  document.getElementById("ai-config").classList.toggle("hidden"));
["ai-url", "ai-model", "ai-key"].forEach(id => {
  const el = document.getElementById(id);
  el.value = localStorage.getItem(id.replace("-", "_")) || "";
  el.addEventListener("change", () => {
    localStorage.setItem(id.replace("-", "_"), el.value);
    // remember which host this key belongs to, so it is never sent elsewhere
    if (id === "ai-key") localStorage.setItem("ai_key_host", urlHost(AI_CFG.url));
  });
});
aiPost("Vanakkam! I'm your City Planner. I read the live map — ask me where trees, lakes or white roofs help most. தமிழிலும் கேட்கலாம்.", "bot");

// ---------- bilingual proposal: wrap the English builder, append Tamil ----------
function tamilProposal() {
  const s = updateScores();
  const who = esc(document.getElementById("p-name").value || "ஒரு குடிமகன்");
  const ward = esc(document.getElementById("p-ward").value || "___");
  const spent = ((PHYS.BUDGET - state.budget) / 1e7).toFixed(2);
  const lakes = LAKES.filter((_, i) => state.lakeRestored[i]).map(l => l.name).join(", ") || "—";
  const treeMoves = state.moves.filter(m => m.label.includes("Trees")).length;
  const roofMoves = state.moves.filter(m => m.label.includes("roofs")).length;
  return `
    <hr style="margin:16px 0">
    <div class="ta-section" lang="ta">
    <h1>வார்டு காலநிலை முதலீட்டு முன்மொழிவு — சென்னை</h1>
    <p><i>முன்மொழிபவர்: <b>${who}</b>, வார்டு ${ward} — நாசா/ஈசா செயற்கைக்கோள் தரவுகளின் அடிப்படையில் (SimChennai).</i></p>
    <h2>பெறுநர்: வார்டு கவுன்சிலர், பெருநகர சென்னை மாநகராட்சி</h2>
    <table>
      <tr><td>மர நடவு பகுதிகள் (ஒவ்வொன்றும் ~9 ஹெக்டேர்)</td><td>${treeMoves}</td></tr>
      <tr><td>வெண்மை (குளிர்) கூரை பகுதிகள்</td><td>${roofMoves}</td></tr>
      <tr><td>மீட்டெடுக்கப்பட்ட ஏரிகள்</td><td>${lakes}</td></tr>
      <tr><td>மொத்த செலவு</td><td>₹${spent} கோடி</td></tr>
      <tr><td>குளிர்ந்த தெருக்களுக்கு மாறிய மக்கள்</td><td>${s.cooled.toLocaleString()}</td></tr>
      <tr><td>வெள்ள அபாயத்திலிருந்து காக்கப்பட்ட கட்டிடங்கள்</td><td>${s.dry.toLocaleString()}</td></tr>
    </table>
    <p>மரங்கள் நிலத்தை குளிர்விக்கின்றன; ஏரிகள் மழைநீரை சேமித்து வெள்ளத்தை தடுக்கின்றன;
    வெண்மை கூரைகள் கட்டிட வெப்பத்தை குறைக்கின்றன. இந்த கணக்கீடுகள் வெளியிடப்பட்ட
    அறிவியல் ஆய்வுகளின் அடிப்படையில் அமைந்தவை (ஆதாரங்கள்: ஆங்கிலப் பக்கம்).</p>
    </div>`;
}
const _buildProposalEnglish = buildProposal;
buildProposal = function () {
  _buildProposalEnglish();
  // the evidence-based action plan built from today's real news, then Tamil
  const ap = ((typeof actionPlanHTML === "function") ? actionPlanHTML() : "") +
             ((typeof lifelinesHTML === "function") ? lifelinesHTML() : "");
  const ta = tamilProposal();
  document.getElementById("proposal").innerHTML += ap + ta;
  document.getElementById("plan-preview").innerHTML += ap + ta;
};
