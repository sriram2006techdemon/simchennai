// juice.js — the addiction layer: toasts, badges, daily missions, records, confetti.
// RULE: everything here is cosmetic. It never touches physics, scores, or costs.

// ---------- floating toasts over the map ----------
const toastBox = document.createElement("div");
toastBox.id = "toast-box";
document.getElementById("map").appendChild(toastBox);
function toast(text, cls) {
  const t = document.createElement("div");
  t.className = "toast " + (cls || "");
  t.textContent = text;
  toastBox.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

// ---------- confetti (its own tiny canvas; loop only runs while bursting) ----------
const confCv = document.createElement("canvas");
confCv.id = "confetti-canvas";
document.getElementById("map").appendChild(confCv);
const confCtx = confCv.getContext("2d");
let confetti = [];
function burstConfetti(n) {
  confCv.width = confCv.offsetWidth; confCv.height = confCv.offsetHeight;
  const colors = ["#2ea043", "#58a6ff", "#ffd23f", "#f0883e", "#f85149"];
  for (let i = 0; i < n; i++) confetti.push({
    x: confCv.width / 2 + (Math.random() - 0.5) * 200, y: confCv.height * 0.35,
    vx: (Math.random() - 0.5) * 7, vy: -4 - Math.random() * 5,
    c: colors[i % colors.length], r: 3 + Math.random() * 4, a: 1
  });
  if (confetti.length === n) confettiLoop(); // start only when idle
}
function confettiLoop() {
  confCtx.clearRect(0, 0, confCv.width, confCv.height);
  confetti = confetti.filter(p => p.a > 0.02);
  if (!confetti.length) return;               // stops itself — zero idle cost
  for (const p of confetti) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.18; p.a *= 0.985;
    confCtx.globalAlpha = p.a;
    confCtx.fillStyle = p.c;
    confCtx.fillRect(p.x, p.y, p.r, p.r);
  }
  confCtx.globalAlpha = 1;
  requestAnimationFrame(confettiLoop);
}

// ---------- badges ----------
const BADGES = [
  { id: "first-step",  icon: "👣", name: "First Step",     test: s => state.moves.length >= 1 },
  { id: "lake-healer", icon: "💧", name: "Lake Healer",    test: s => state.lakeRestored.some(Boolean) },
  { id: "cool-10k",    icon: "🌿", name: "10k Cooler",     test: s => s.cooled >= 10000 },
  { id: "cool-50k",    icon: "🌳", name: "50k Cooler",     test: s => s.cooled >= 50000 },
  { id: "cool-100k",   icon: "🌲", name: "Lakh Cooler",    test: s => s.cooled >= 100000 },
  { id: "guardian",    icon: "🛡️", name: "Flood Guardian", test: s => s.dry >= 1000 },
  { id: "plumber",     icon: "🕳", name: "Drain Doctor",   test: s => state.drains.some(v => v > 0) },
  { id: "reporter",    icon: "📰", name: "Problem Solver", test: s => typeof solvedNews === "function" && solvedNews().length >= 3 },
  { id: "thrifty",     icon: "🪙", name: "Thrifty Hero",   test: s => s.score >= 3000 && state.budget >= PHYS.BUDGET / 2 },
  { id: "city-saver",  icon: "🏆", name: "City Saver",     test: s => s.score >= 8000 }
];
function earnedBadges() { try { return JSON.parse(localStorage.getItem("sc_badges") || "[]"); } catch (e) { return []; } }
function renderBadges() {
  const got = earnedBadges();
  document.getElementById("badge-shelf").innerHTML = BADGES.map(b =>
    `<span class="badge${got.includes(b.id) ? "" : " locked"}" title="${b.name}">${b.icon}</span>`).join("");
}
function checkBadges(s) {
  const got = earnedBadges();
  for (const b of BADGES) {
    if (!got.includes(b.id) && b.test(s)) {
      got.push(b.id);
      localStorage.setItem("sc_badges", JSON.stringify(got));
      toast(`${b.icon} Badge earned: ${b.name}!`, "gold");
      burstConfetti(60);
    }
  }
  renderBadges();
}

// ---------- daily mission (seeded by the date — same for every player today) ----------
function todaysMission() {
  const d = new Date();
  const seed = d.getFullYear() * 372 + (d.getMonth() + 1) * 31 + d.getDate();
  const target = 20000 + (seed % 5) * 5000;              // 20k…40k people
  const key = "sc_daily_" + d.toISOString().slice(0, 10);
  return { target, key, done: !!localStorage.getItem(key) };
}
function renderMission(s) {
  const m = todaysMission();
  const el = document.getElementById("challenge-banner");
  if (m.done) { el.innerHTML = `<b>✅ Today's mission complete!</b> Come back tomorrow for a new one.`; el.className = "done"; return; }
  const pct = Math.min(100, Math.round(100 * (s ? s.cooled : 0) / m.target));
  el.className = "";
  el.innerHTML = `<b>🎯 Today's mission:</b> cool ${m.target.toLocaleString()} people
    <div class="mission-bar"><div style="width:${pct}%"></div></div>`;
}
function checkMission(s) {
  const m = todaysMission();
  if (!m.done && s.cooled >= m.target) {
    localStorage.setItem(m.key, "1");
    toast("🎯 DAILY MISSION COMPLETE!", "gold");
    burstConfetti(120);
  }
  renderMission(s);
}

// ---------- personal best ----------
function checkRecord(s) {
  const best = +(localStorage.getItem("sc_best") || 0);
  const bestEl = document.getElementById("score-val");
  if (s.score > best && best > 0) toast(`🏆 NEW PERSONAL BEST: ${s.score.toLocaleString()}!`, "gold");
  if (s.score > best) localStorage.setItem("sc_best", s.score);
  bestEl.title = "Personal best: " + Math.max(best, s.score).toLocaleString();
}

// ---------- hook into the game: react AFTER each successful move ----------
const _spendReal = spend;
spend = function (cost, label) {
  const before = updateScores();
  const ok = _spendReal(cost, label);
  if (ok) setTimeout(() => {                 // runs after the move's effects apply
    const after = updateScores();
    const dCooled = after.cooled - before.cooled;
    const dDry = after.dry - before.dry;
    if (dCooled > 0) toast(`❄️ +${dCooled.toLocaleString()} people cooled`);
    if (dDry > 0) toast(`🌊 +${dDry.toLocaleString()} buildings saved`);
    if (label.includes("restored")) burstConfetti(90); // lakes deserve a party
    checkBadges(after); checkMission(after); checkRecord(after);
    if (typeof checkNewsSolved === "function") checkNewsSolved(); // did we fix a real reported problem?
    if (typeof refreshDrainage === "function") refreshDrainage(); // repaint the pipes you just fixed
  }, 50);
  return ok;
};

// boot
renderBadges();
renderMission(null);
