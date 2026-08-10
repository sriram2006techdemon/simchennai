# SimChennai 🌊🌳


**SimCity, but the city is real.** A web game on the real map of Chennai.
You plant trees, restore dead lakes, and paint roofs white — and real-physics
heat and flood layers respond. When you finish, the game prints a one-page
proposal you can hand to your ward councillor.

> *"When you win the game, the city wins for real."*

---

## Opening the project in VS Code

```bash
code C:\Users\srira\simchennai
```

Then just press **F5**. VS Code starts the web server and opens the game in a
browser with the debugger attached. Press **Shift+F5** to stop — it shuts the
server down for you.

What's set up for you in `.vscode/`:

| File | What it does |
|---|---|
| `launch.json` | F5 → runs the game (Edge, or pick Chrome from the dropdown) |
| `tasks.json` | Starts/stops the server on port 8778 |
| `settings.json` | 2-space tabs, word wrap, sensible defaults |
| `extensions.json` | Optional extension suggestions (nothing is required) |

**Debugging tip:** open any `.js` file in `app/` and click in the left margin to
set a breakpoint — e.g. inside `cellFlood` in `physics.js`. Press F5, play the
game, and VS Code will pause there so you can inspect every number. This is the
fastest way to actually *learn* how the model works.

**After you edit a `.js` or `.css` file**, bump the `?v=` number in
`index.html` (there's one on each script tag). That forces the browser to load
your new code instead of a cached old copy — a stale cache once cost us an hour
of confusing debugging.

## How to run it without VS Code (30 seconds)

You need Python (any recent version) and internet (for map tiles).

```
python -m http.server 8778 --directory app
```

Then open **http://localhost:8778** in any browser. That's it. No install, no build.

**It's 3D.** The map is a real 3D engine (MapLibre GL, free): the camera flies
in like a drone, you can rotate/tilt with right-mouse-drag (or the 2D/3D button,
top-right), and real buildings rise from the streets when you zoom into a
neighbourhood. During the flood replay, rain falls across the screen and the
camera swings into a storm-chase angle. Map tiles come free from OpenFreeMap
(no API key), so this needs internet at demo time — hotspot is enough.

**🔥 Heat towers.** Tick "Heat as 3D towers" in Play mode: every hot cell
rises as a glowing column — 130 m of height per degree above 30°C, yellow to
danger-red. Plant trees and watch the towers physically sink (each +10% canopy
= exactly 52 m shorter, straight from the Ziter coefficient). It turns an
invisible problem into a skyline you can demolish.

**🚶 Walk Mode.** Press the walk button (right side of the map), then click any
street. The camera dives to eye level and slowly circles that exact spot —
hand the judge the mouse and say "stand outside your house." Bonus: inside a
hot zone with towers on, the sky itself glows orange. Press ✕ to fly home.

**🧍 EXPLORER MODE — walk the real city as a character.** Press the 🧍 button
(or "Walk there myself" on any news card). You control a 3D character standing
on a real Chennai street, with real OpenStreetMap buildings around you.

| Key | Does |
|---|---|
| `W A S D` / arrows | walk |
| `Q` `E` | turn |
| `F` | fix the problem you're standing at |
| `Esc` | leave |

The HUD shows the **real street name** under your feet, that street's live
surface temperature and flood risk, and a compass arrow to the nearest
unsolved reported problem with its distance. Walk within 150 m and a prompt
appears — press `F` and you fix it right there, on foot, spending real budget
and updating every score.

*Honest limit for judges:* you walk the real street network and real building
footprints and heights. You cannot walk **inside** buildings — no open dataset
contains Chennai's building interiors.

---

## How to play

**1. PAST — The Lake Ledger.** Drag the year slider from 1991 to 2025 and watch
Chennai's lakes disappear. The panel keeps a "receipt" of every hectare lost.
Press **Replay the flood** to see the real 1 Dec 2015 storm (494 mm) — notice
the water pools exactly where lakes used to be. Press **Undo history** to put
the 1991 lakes back and watch the same storm do far less damage.
Click any lake to read its **obituary** (born, died, cause of death).

**2. PLAY — Fix the city.** You have **₹10 crore**. Three moves:
- 🌳 **Plant trees** — click the map. +10% tree cover ≈ 0.4°C cooler (real research).
- 🏠 **Cool roofs** — click the map. White paint ≈ 1.5°C cooler (proven in Ahmedabad).
- 💧 **Restore a lake** — pick the tool, then click a grey ghost lake.
Switch between HEAT and FLOOD views. Drag the **storm slider** to test any
size of rain. Your scores: people moved to cooler streets, buildings saved
from flooding, and a City Score with a thrift bonus (spending less = higher multiplier).

**3. X-RAY — the Climate Report Card.** Every area of the city gets a heat
score, a flood score, and a grade from A to E — computed live from the same
physics as the game, so planting trees in Play mode genuinely improves your
area's grade. It also ranks all areas worst-first ("who needs help first"),
names the right first fix for each (trees vs cool roofs vs which lake to
restore), and draws the grades on the 3D map. Pick your area from the list or
just click the map. Pitch line: *"Every street has a climate report card.
We wrote it — from space."*

**4. FUTURE — File your plan.** Type your name and ward number, press print.
Out comes a real costed proposal for the Greater Chennai Corporation —
**in English AND Tamil** — with every scientific source cited at the bottom.

**🧠 The AI City Planner** (bottom-right, always available). Ask it anything:
*"where should I plant trees?", "which lake next?", "what's my score?"* —
it answers from the LIVE map data, never from imagination. How it works:
1. Every question first gathers the real numbers (budget, scores, hottest
   populated area, best affordable lake).
2. Those facts go to a free local AI (Ollama on your laptop — it auto-detects
   whichever model you have installed). The ⚙ gear lets you plug in any
   free-tier cloud API (Groq, OpenRouter) instead.
3. **No AI available? It still answers** — a built-in offline planner computes
   the mathematically best move from the same facts. The chatbot can never
   show an error, which is exactly what you want in front of judges.

---

## What's in each file

| File | What it is, simply |
|---|---|
| `app/index.html` | The page: top bar, map, side panels. |
| `app/data.js` | The city: a 72×72 grid (height, buildings, trees, people per square) + 8 real lakes with real 1991 vs 2025 sizes. Currently generated to look like Chennai; replace with real satellite exports (see below). |
| `app/physics.js` | The science. Every rule is one multiplication with its research paper named. Show this file to judges. |
| `app/game.js` | The engine: 3D map (MapLibre GL), drone camera moves, rain effect, layers, budget, scores, PDF. |
| `app/news.js` | City Pulse: 8 documented Chennai problems pinned to real places, each with an in-game cure, an auto-solve test, and a real-life action. `loadLiveFeed()` is the hook to swap in a live feed later. |
| `app/explorer.js` | Explorer Mode: the walkable 3D character, street-name HUD, problem compass, fix-on-foot. |
| `app/xray.js` | The Climate Report Card: A–E grades, worst-first ranking, grade circles on the map. |
| `app/juice.js` | The fun layer: toasts, 10 badges, daily mission, personal best, confetti. Cosmetic only — never touches physics. |
| `app/ai.js` | The AI City Planner: live map facts → local Ollama (or any free API) → grounded advice; offline math fallback; Tamil proposal. |
| `app/style.css` | The dark look + the clean print layout for the proposal. |
| `gee/01–04_*.js` | Four scripts for Google Earth Engine (free) that download the REAL data: heat, 30-year lake history, the observed 2015 flood, elevation + population. |
| `BLUEPRINT.md` | The full competition plan: demo script, pitch deck, jury Q&A, scale story. |

## 🛰️ Real Chennai data — one button, no login

Press **"Load REAL Chennai data"** in the top bar. The game downloads, for all
5,184 map cells:

| Layer | Source | Free? |
|---|---|---|
| Ground elevation | Open-Elevation (NASA SRTM) | yes, no key |
| Building density | OpenStreetMap via Overpass | yes, no key |
| Parks / trees / green cover | OpenStreetMap via Overpass | yes, no key |

It caches in your browser, so you fetch once and stay real — **including
offline at the competition**. The 💾 button saves it as `city_real.json` to
ship with the project.

**Proof it's real** (measured after the import): Marina beach 0 m, Pallikaranai
marsh 1 m, Velachery 6 m, T. Nagar 12 m, Ambattur 15 m — real Chennai
topography, ranging −4 m to 102 m across the city.

**The killer jury moment:** nobody tells the model which areas flood. Run the
494 mm storm on the real terrain and it outputs Velachery **100%**, Pallikaranai
**100%**, Ambattur **8%**, western high ground **0%** — it independently
rediscovers the exact places that drowned in 2015, from NASA elevation alone.

Still needs a Google Earth Engine login (free): satellite land-surface
temperature and WorldPop population. Run `gee/01_heat_lst.js` and
`gee/04_elevation_nasadem.js` — they drop into the same arrays. Until then the
game estimates population from real building density.

## Swapping in real NASA/ESA data (Week 1 of the plan)

1. Make a free account at https://code.earthengine.google.com
2. Paste each script from `gee/` and press Run — the exports land in your Google Drive.
3. Convert the GeoTIFFs to the grid in `data.js` (any GIS tool or a small Python
   script with `rasterio`: average the ~4–5 satellite pixels that fall inside
   each game cell → write the same arrays `elev, builtup, canopy, pop`).
   The game code needs **zero changes** — `data.js` is the only file that
   knows where the numbers came from.

## The science (the whole model, honestly)

| Rule | Number | Source |
|---|---|---|
| Trees cool | −0.4°C per +10% canopy | Ziter et al., PNAS 2019 |
| Cool roofs | −1.5°C fully treated | Akbari, Menon & Rosenfeld 2009 |
| Lakes store rain | area × 1.5 m depth | Chennai eri-tank engineering norm |
| Lakes cool nearby | ~1.2°C, fading to zero at 800 m | Sun & Chen 2012 (report up to ~1.7°C) |
| The storm | 494 mm / 24 h | IMD, Tambaram, 1 Dec 2015 |
| Pallikaranai loss | ~5,500 → ~650 ha | Care Earth Trust / TN Forest Dept |

This is a **screening model**: it ranks options honestly, it does not replace
engineering design. Say exactly that to judges — it's the correct answer.

## Demo tip

The winning 30 seconds: scrub 1991→2025 in silence, replay the flood, then
hand the judge the mouse and say *"You have ₹10 crore. Cool your street."*
Print their plan. Full script in `BLUEPRINT.md`, section 3.
