// livenews.js — LIVE Chennai disaster news, inside the game, top-left.
//
// The headlines are real and current: server.py fetches Google News for
// Chennai-only flood/rain/cyclone/heat/lake/drain stories and hands them to
// this panel. Click a story to read it; click ▶ to watch news footage of it.
//
// If the server isn't running (plain `python -m http.server`), the panel says
// so quietly and the game carries on. It can never break the demo.

const LIVE = {
  items: [],
  govt: [],
  idx: 0,
  timer: null,
  open: true,
  ROTATE_MS: 7000,
  REFRESH_MS: 15 * 60 * 1000
};

const TAG_COLOR = {
  FLOOD: "#22c8ff", CYCLONE: "#a78bfa", HEAT: "#ff7a2f",
  DRAINS: "#8b7cf6", WETLAND: "#34d17a"
};

// ---------- build the panel ----------
const liveEl = document.createElement("div");
liveEl.id = "live-news";
liveEl.innerHTML = `
  <div id="live-head">
    <span class="live-dot"></span>
    <span class="live-title">LIVE · CHENNAI</span>
    <span id="live-count"></span>
    <button id="live-toggle" title="Hide / show">–</button>
  </div>
  <div id="live-body">
    <div id="live-story" class="live-loading">connecting to news…</div>
    <div id="live-actions">
      <button id="live-prev" title="Previous story">‹</button>
      <button id="live-watch" title="Watch news footage">▶ Watch</button>
      <button id="live-read" title="Read the full story">Read</button>
      <button id="live-next" title="Next story">›</button>
    </div>
  </div>`;
document.getElementById("map").appendChild(liveEl);

// ---------- fetch ----------
async function loadLiveNews() {
  try {
    const res = await fetch("/api/news", { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const j = await res.json();
    if (!j.ok || !j.items || !j.items.length) throw new Error(j.error || "no stories");
    LIVE.items = j.items;
    LIVE.govt = j.govt || [];        // what the CM / Corporation say they're doing
    LIVE.idx = 0;
    document.getElementById("live-count").textContent = `${j.items.length} stories · ${j.fetched}`;
    showStory();
    startRotation();
  } catch (e) {
    document.getElementById("live-story").innerHTML =
      `<div class="live-off">📴 Live news needs the project server.<br>
       Run <code>python server.py</code> instead of http.server.<br>
       <span>Everything else works exactly as normal.</span></div>`;
    document.getElementById("live-count").textContent = "offline";
  }
}

// ---------- show one story ----------
function timeAgo(dateStr) {
  const t = Date.parse(dateStr);
  if (isNaN(t)) return "";
  const mins = Math.max(1, Math.round((Date.now() - t) / 60000));
  if (mins < 60) return mins + "m ago";
  const h = Math.round(mins / 60);
  if (h < 24) return h + "h ago";
  return Math.round(h / 24) + "d ago";
}

function showStory() {
  const n = LIVE.items[LIVE.idx];
  if (!n) return;
  const col = TAG_COLOR[n.tag] || "#22c8ff";
  document.getElementById("live-story").innerHTML = `
    <div class="live-tagline">
      <span class="live-tag" style="background:${col}">${esc(n.tag)}</span>
      <span class="live-time">${esc(timeAgo(n.date))}</span>
    </div>
    <div class="live-headline">${esc(n.title)}</div>
    <div class="live-source">${esc(n.source || "")}</div>`;
}

function startRotation() {
  clearInterval(LIVE.timer);
  LIVE.timer = setInterval(() => {
    if (!LIVE.open || !LIVE.items.length) return;
    LIVE.idx = (LIVE.idx + 1) % LIVE.items.length;
    showStory();
  }, LIVE.ROTATE_MS);
}

// ---------- the video player ----------
const liveVideo = document.createElement("div");
liveVideo.id = "live-video";
liveVideo.innerHTML = `<div id="live-video-inner">
    <div id="live-video-head"><span id="live-video-title"></span><button id="live-video-close">✕</button></div>
    <div id="live-video-body"></div>
  </div>`;
document.body.appendChild(liveVideo);

function watchStory() {
  const n = LIVE.items[LIVE.idx];
  if (!n) return;
  // We cannot search YouTube without a paid key, so we open the search for this
  // exact headline in a new tab — always real footage, never a fabricated link.
  document.getElementById("live-video-title").textContent = n.title;
  document.getElementById("live-video-body").innerHTML = `
    <p class="lv-note">Opening news footage for this story on YouTube.</p>
    <p class="lv-head">“${esc(n.title)}”</p>
    <div class="lv-btns">
      <a class="lv-go" href="${esc(n.video)}" target="_blank" rel="noopener">▶ Watch footage</a>
      <a class="lv-go alt" href="${esc(n.link)}" target="_blank" rel="noopener">📄 Read article</a>
    </div>`;
  liveVideo.classList.add("show");
}
document.getElementById("live-video-close").addEventListener("click", () => liveVideo.classList.remove("show"));
liveVideo.addEventListener("click", e => { if (e.target === liveVideo) liveVideo.classList.remove("show"); });

// ---------- controls ----------
document.getElementById("live-next").addEventListener("click", () => {
  if (!LIVE.items.length) return;
  LIVE.idx = (LIVE.idx + 1) % LIVE.items.length; showStory(); startRotation();
});
document.getElementById("live-prev").addEventListener("click", () => {
  if (!LIVE.items.length) return;
  LIVE.idx = (LIVE.idx - 1 + LIVE.items.length) % LIVE.items.length; showStory(); startRotation();
});
document.getElementById("live-watch").addEventListener("click", watchStory);
document.getElementById("live-read").addEventListener("click", () => {
  const n = LIVE.items[LIVE.idx];
  if (n && n.link) window.open(n.link, "_blank", "noopener");
});
document.getElementById("live-toggle").addEventListener("click", () => {
  LIVE.open = !LIVE.open;
  liveEl.classList.toggle("collapsed", !LIVE.open);
  document.getElementById("live-toggle").textContent = LIVE.open ? "–" : "+";
});

// give the AI planner today's real headlines to talk about
function liveNewsSummary() {
  if (!LIVE.items.length) return "live news unavailable";
  return LIVE.items.slice(0, 3).map(n => `${n.tag}: ${n.title}`).join(" | ");
}

loadLiveNews();
setInterval(loadLiveNews, LIVE.REFRESH_MS);
