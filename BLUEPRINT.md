# SimChennai — "SimCity, but the city is REAL"
### Competition blueprint: product design, physics, build plan, demo, pitch, defense

---

## 0. Originality audit (per your rule)

Things that exist and how we are NOT them:

| Existing thing | What it does | Why SimChennai is different |
|---|---|---|
| SimCity / Cities: Skylines | Fictional city sim | Real map, real satellite data, real ward councillor output |
| Google Environmental Insights Explorer | Static dashboards for officials | No gameplay, no interventions, no citizen loop |
| UrbanFootprint / Replica | Paid planner SaaS | Closed, expensive, US-centric, not a game |
| Minecraft "Block by Block" (UN-Habitat) | Co-design in Minecraft | Fictional geometry, no physics, no satellite ground truth |
| ClimateOS / En-ROADS | Global policy sliders | Not spatial, not street-level, not YOUR street |
| Chennai Flood Map (2015 crowdsource) | Historical crowdsourced flood pins | Archive, not a model; no interventions |

**The genuinely novel combination:** (game loop) × (real satellite time-series of a specific city's ecological memory) × (interventions priced in real municipal budget terms) × (export to an actionable policy PDF for a named ward). No product does all four. The "Lake Ledger" — a scrubbing 30-year forensic timeline of deleted water bodies with the flood replayed on top — is, as far as I can find, unprecedented as a public interactive.

---

## 1. Product design

### 1.1 The three screens

**Screen A — PAST MODE: "The Lake Ledger"**
- Full-bleed Leaflet map of Chennai, dark basemap (CartoDB Dark Matter, free).
- A horizontal timeline scrubber, 1991 → 2025. Dragging it cross-fades annual water-extent rasters (JRC Global Surface Water yearly history) over the map. Lakes visibly shrink and vanish as you scrub.
- A right-side **Ledger panel**: an itemized "receipt" of every major water body, like an accountant's ledger of ecological debt:
  ```
  Pallikaranai Marsh   1991: ~5,500 ha  →  2025: <700 ha   (-87%)
  Velachery Lake       1991:   ~265 ha  →  2025:  ~25 ha   (-90%)
  Villivakkam Lake     ...filled → bus depot
  RUNNING TOTAL LOST:  ████████ ha  = storage for ~N billion litres
  ```
- **Flood replay button ("Dec 1, 2015")**: animates the 2015 flood inundation extent (Sentinel-1/MODIS-derived flood mask or DEM fill from the 494 mm rainfall day) — and highlights, in pulsing red, exactly where the flood footprint overlaps former lakebeds. The thesis lands visually: *the water came back to where it used to live.*
- **"Undo history" toggle**: restores 1991 lake polygons as storage in the flood model → the simulated 2015 inundation visibly shrinks. This is the emotional core and the bridge to Play Mode.

**Screen B — PLAY MODE: the game**
- Same map, ward boundaries overlaid (Greater Chennai Corporation's 200 wards; boundaries available as open GeoJSON from GCC/DataMeet).
- Two live data layers the player toggles: **HEAT** (Landsat land-surface-temperature, colored inferno) and **FLOOD** (depression-fill flood-risk from NASADEM + drainage-deficit index).
- **Three moves**, each a brush the player paints on the map, each with a real unit cost so the whole game is a budget exercise:

  | Move | Brush | Effect (see physics §1.3) | In-game cost (real-ish) |
  |---|---|---|---|
  | 🌳 Plant trees | paint canopy % onto 100 m cells | cools LST | ₹3,000/tree ≈ ₹12 lakh/ha of new canopy (Miyawaki-style costing) |
  | 💧 Restore lake | click a former-lakebed polygon (from the Ledger) | adds flood storage + local cooling | ₹50 lakh–₹5 cr per lake (dredging/eviction cost class) |
  | 🏠 Cool roofs | paint roof-albedo on built-up cells | cools LST, small runoff bonus | ₹300/m² (white lime/coating — GCC's actual cool-roof pilot rate class) |

- Player gets a **ward budget** (e.g., ₹10 crore — roughly one ward's plausible discretionary capital works envelope) and a target: *"Cool your ward 1.5°C and cut flood-exposed area 30% before the money runs out."*

**Screen C — FUTURE MODE: the export**
- "File your plan" button → generates a one-page PDF (client-side, jsPDF):
  - Ward number + councillor designation line, map thumbnail of interventions,
  - Itemized costed table of moves, modeled ΔT and Δflood-area with citations footnoted,
  - QR code linking back to the live interactive plan.
- Framing text: *"Prepared by a resident of Ward N using open NASA/ESA data."* It is a **participatory budgeting instrument**, not a petition.

### 1.2 Scoring
Score = weighted sum, shown as three meters that fill in real time:
- **Cool score**: population-weighted °C reduction (heat matters where people are — weight ΔLST by WorldPop density raster).
- **Dry score**: buildings removed from modeled flood extent (count building footprints — Google Open Buildings, free — leaving the flood mask).
- **Frugality multiplier**: (budget remaining / budget) × 0.5 + 1 — rewards cheap wins, punishes brute force. This teaches the real lesson: *restoring one lake outperforms ₹5 crore of concrete.*
- Leaderboard is **per ward**, so classmates compete over their own neighborhoods.

### 1.3 The physics rules (the exact numbers, with sources)

Keep every rule to one multiply — auditable by a judge in 10 seconds.

1. **Trees → heat.** ΔLST = −k_t × Δcanopy_fraction, with **k_t = 4°C per 100% canopy** in the 0–40% range ⇒ **+10 pp canopy ≈ −0.4°C**, ramping to a supra-linear bonus above 40% canopy (Ziter et al., *PNAS* 2019: midday air temp ~1.5°C cooler above ~40% canopy; LST responses in Indian cities often larger — cite Landsat NDVI–LST regression you'll fit yourself in GEE as the calibration, which is a great jury flex: "our coefficient is fit on Chennai's own pixels").
2. **Cool roofs → heat.** Raising roof albedo 0.2 → 0.6 reduces roof surface temp ~10°C and neighborhood LST by **~1.5°C per 100% of roof area treated** (Akbari, Menon & Rosenfeld 2009; Ahmedabad cool-roof program measured indoor reductions 2–5°C). Rule: ΔLST = −1.5°C × (treated roof fraction of cell).
3. **Lakes → flood.** Storage = area × operational depth (use **1.5 m** as conservative mean for Chennai tanks). Restoring 100 ha ⇒ **1.5 million m³ = 1.5 billion litres** intercepted. Compare to Dec 1, 2015: **494 mm in 24 h** (IMD Tambaram) ⇒ a restored Pallikaranai at 4,800 ha extra × 1.5 m ≈ 72 Mm³ ≈ the runoff of ~145 km² of catchment that day. Flood model: subtract storage from the DEM fill volume in the lake's contributing sub-basin, re-render inundation.
4. **Lakes → heat (bonus).** Water bodies cool surroundings ~1–2°C within ~500 m (Indian-city UHI literature; Sun & Chen 2012 give ~1.7°C edge effect). Rule: −1°C within 300 m buffer, feathered.
5. **Trees → flood (bonus).** Canopy interception + infiltration: credit **10% runoff reduction per 20 pp canopy** on the cell (bounded; based on CN-method sensitivity, cite USDA TR-55 curve-number shifts).

Every coefficient lives in one visible `physics.js` file with citation comments — that file IS a jury exhibit.

---

## 2. Week-by-week build plan

### Datasets (all free, all in Earth Engine)
| Layer | GEE asset ID | Use |
|---|---|---|
| LST | `LANDSAT/LC08/C02/T1_L2` band ST_B10 (×0.00341802 + 149 − 273.15) | heat layer, summer median 2023–25 |
| NDVI/canopy proxy | same Landsat, (B5−B4)/(B5+B4) | tree layer + your Chennai LST~NDVI calibration |
| Lake history | `JRC/GSW1_4/YearlyHistory` 1984–2021 | the Lake Ledger scrubber |
| Elevation | `NASA/NASADEM_HGT/001` | flood fill model |
| Rainfall (2015) | `UCSB-CHG/CHIRPS/DAILY` (2015-11-30 → 12-02) | flood replay forcing |
| Flood extent 2015 | `COPERNICUS/S1_GRD` VV backscatter drop, Dec 2015 vs Nov baseline | observed flood mask |
| Population | `WorldPop/GP/100m/pop` (IND 2020) | population-weighted scoring |
| Built-up / roofs | `GOOGLE/Research/open-buildings/v3/polygons` | cool-roof targets, dry score |

### Week 1 — Data (all in GEE code editor, export static tiles/GeoJSON so demo needs NO live GEE):
- Day 1–2: Chennai AOI + ward GeoJSON; export JRC yearly water rasters 1991–2021 as PNG tile pyramids (`ee.Image.getMap` → save XYZ tiles, or export COGs and tile with `gdal2tiles`).
- Day 3–4: Landsat summer-median LST 2023–25 → export; fit LST-vs-NDVI regression per landcover in GEE (this is your calibrated k_t).
- Day 5: Sentinel-1 2015 flood mask; NASADEM fill-depression raster (`ee.Terrain` + iterative fill, or precompute with `pysheds` locally on the exported DEM — easier).
- Starter snippet (GEE JS) for LST:
  ```js
  var aoi = ee.Geometry.Rectangle([80.0, 12.8, 80.35, 13.25]);
  var lst = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2')
    .filterBounds(aoi).filterDate('2023-03-01','2025-06-30')
    .filter(ee.Filter.calendarRange(3,6,'month'))
    .filter(ee.Filter.lt('CLOUD_COVER',10))
    .map(function(i){ return i.select('ST_B10')
      .multiply(0.00341802).add(149).subtract(273.15)
      .rename('lst_c'); })
    .median().clip(aoi);
  Export.image.toDrive({image: lst, region: aoi, scale: 100, ...});
  ```
- Sentinel-1 flood:
  ```js
  var before = s1.filterDate('2015-11-01','2015-11-25').median();
  var during = s1.filterDate('2015-12-02','2015-12-06').min();
  var flood = during.select('VV').lt(-17)
      .and(before.select('VV').gt(-15)); // water = dark backscatter
  ```

### Week 2 — Game engine (pure static frontend: Leaflet + vanilla JS/Canvas, hostable on GitHub Pages for ₹0):
- Grid model: 100 m cells as a typed array; each cell {lst, canopy, roofArea, elev, ward, pop}. Baked from Week-1 exports via a Python preprocessing script → one `city.bin`/JSON.
- Brushes mutate cells → `physics.js` recomputes ΔLST instantly (it's per-cell multiplies — 60 fps easy) → recolor a Canvas overlay on Leaflet.
- Flood model: precompute depression basins + fill-volume curves offline (pysheds); at runtime, lake restoration subtracts volume from its basin's curve → threshold → mask. (This is the one clever precompute that makes "real hydrology" run in a browser.)
- Timeline scrubber = cross-fading pre-rendered PNG tile layers. Cheap, gorgeous.

### Week 3 — Ledger polish, scoring, PDF export (jsPDF + qrcode.js), leaderboard (localStorage or free Supabase tier), demo hardening (everything offline-capable — judges' venue WiFi always fails), playtesting with 10 classmates, deck.

Team split (3 students): **Data** (GEE exports, calibration), **Engine** (Leaflet/canvas/physics), **Experience** (Ledger UI, PDF, deck, script).

---

## 3. Live jury demo script (7 minutes)

1. **(0:00) Cold open, no slides.** Map of Chennai, 1991. "This is our city the year I— the year before any of us were born. Watch." Drag the scrubber to 2025. Lakes wink out one by one; the Ledger tallies losses like a cash register. Stop. Silence beat. "Chennai deleted 87% of Pallikaranai. Cities don't drown by accident. They drown by ledger."
2. **(1:30) The flood.** Press *Dec 1, 2015*. Inundation blooms. Then toggle the red overlay: "Every red zone is a former lakebed. The water didn't invade. It came home."
3. **(2:30) The undo — emotional beat.** "What if we could undo history?" Click *Restore 1991 lakes* → replay 2015 → the flood visibly shrinks around Velachery. "Same rain. Different city. That's not an animation — that's NASA elevation data and 494 millimetres of measured rainfall."
4. **(3:30) HAND THE JUDGE THE MOUSE.** "Ma'am/Sir — which part of Chennai do you live in?" Zoom to their ward. "You have ₹10 crore. Cool your street." Let them paint trees, watch their own block change color, watch the score meters move. (Rehearse recovery lines for every judge behavior: if they overspend — "Congratulations, you've just experienced a municipal budget"; if they restore a lake — "You just outperformed most master plans.")
5. **(5:30) The kicker.** Click *File your plan*. The PDF appears with THEIR moves, costed and cited, addressed to THEIR ward councillor. Hand them the printout if you can print one in advance for a pre-baked ward. "When you win the game, the city wins for real."
6. **(6:30) Scale line.** Change two coordinates in a config box live → map jumps to Madurai/Mumbai. "Every Indian city has a ledger. We just opened Chennai's first."

**Dark-room contingency:** everything runs from a local folder; carry it on two laptops and a phone hotspot.

---

## 4. Pitch deck (8 slides)

1. **Hook**: black slide, one line — *"When you win the game, the city wins for real."*
2. **The wound**: 2015 photo + one stat (494 mm / 470+ deaths / ₹15,000 cr loss) + "Pallikaranai: 5,500 ha → 700 ha."
3. **The insight**: dashboards inform officials; games recruit citizens. Nobody has made the real city playable.
4. **The product**: three modes in one screenshot strip — Ledger / Play / PDF.
5. **The science**: the physics table with citations; "coefficients calibrated on Chennai's own Landsat pixels."
6. **The demo proof**: photo of a judge/classmate holding their exported ward plan.
7. **Scale + model**: any Indian city = 2 coordinates; ₹0 stack (GEE + GitHub Pages); partners = schools, ward sabhas, NGOs (Care Earth Trust works on Pallikaranai).
8. **The ask/close**: "SimCity taught a generation to build fictional cities. SimChennai teaches ours to repair a real one."

---

## 5. Policy & scale story

- **Citizen's digital twin, from the bottom up.** Government digital twins (Smart Cities Mission dashboards) point at citizens; SimChennai is the first twin citizens point back. Free, no login, no permissions needed — it uses only open satellite data and public ward boundaries.
- **Participatory budgeting rail**: Tamil Nadu ward sabhas and GCC's participatory budget pilots need structured citizen input; the exported PDF is exactly that artifact — costed, mapped, cited. A teacher can run a class where every student files a plan for their own ward: **200 wards, 200 plans, one school term.**
- **Replication**: `config.json` = {city name, bbox, ward GeoJSON URL}. GEE scripts re-run per city in ~1 hour. Mumbai's Mithi, Bengaluru's Bellandur, Hyderabad's Hussain Sagar — every city has a Lake Ledger waiting.
- **Institutional adjacency without dependency**: aligns with NASA SERVIR / ISRO Bhuvan open-data missions; usable in NCERT geography curriculum as-is.

---

## 6. Five hardest jury questions, with answers

1. **"Your model is too simple to guide real policy."**
   "Correct — and deliberately. It's a first-order screening model, the same class planners use for options screening. Every coefficient is one visible line with a peer-reviewed citation, and our tree-cooling coefficient is regression-fit on Chennai's own Landsat pixels. We claim direction and ranking, not decimal precision — and for choosing between a lake and a flyover, direction and ranking are what a ward budget needs."
2. **"How is this not just SimCity with a skin?"**
   "SimCity simulates a fiction with hidden rules. We simulate a real city with open rules and real data, and the output leaves the game: a costed proposal to a real councillor. SimCity ends when you close it; SimChennai ends at a ward office."
3. **"Where does canopy/roof data come from — isn't this made up?"**
   "Baseline canopy is Landsat NDVI, buildings are Google Open Buildings v3, elevation is NASADEM, lake history is the JRC Global Surface Water archive — all published, versioned datasets. The only thing the player adds is the intervention; the response comes from the data."
4. **"What stops it being a toy that changes nothing?"**
   "Three things: population-weighted scoring so effort flows to where people live; real budget constraints so plans are feasible; and the PDF export, which converts play into the exact input format participatory budgeting lacks. One school term can produce a plan for all 200 wards."
5. **"Why should we trust student-built flood modeling after real agencies got 2015 wrong?"**
   "We don't forecast floods — we replay an observed one. The 2015 extent is Sentinel-1 radar observation, not our model. Our only modeled claim is subtraction: storage that existed in 1991 would have intercepted a computable volume. That's arithmetic on measurements, and we show the arithmetic."

---

## 7. Three ways to make it even more original

1. **"The Obituary Layer."** Every deleted lake gets a clickable obituary card: name, birth (first map record — many Chola-era eri tanks are 1,000+ years old), date of death (last year JRC shows water), cause of death (bus depot / IT corridor / housing board), and what it now costs the city per monsoon. Turning data into grief is a rhetorical weapon no dashboard has. Crowd-source photos of "what stands there now."
2. **"Monsoon Mode" — asynchronous multiplayer against the rain.** Every real IMD heavy-rain warning for Chennai triggers a 48-hour live event: all players' saved ward plans are stress-tested against the actual forecast rainfall, and the city-wide leaderboard reranks. The game breathes with the real monsoon — a living link no sim has ever had.
3. **"Ledger bonds" — heritage water accounting.** Frame every restored lake in the game as repaying principal on a 30-year ecological debt, with a running city-wide "debt clock" (hectares × litres × ₹ flood damage avoided). Pitch line: *"Chennai doesn't have a flooding problem. It has an unpaid loan from its own lakes."* This reframing — floods as debt service — is original, quotable, and gives journalists the headline that wins you coverage beyond the jury.

---

*Every number above is checkable: Pallikaranai ~5,500→~600-700 ha (Care Earth Trust / TN Forest Dept.), 494 mm Tambaram 1 Dec 2015 (IMD), Ziter et al. PNAS 2019, Akbari et al. 2009, JRC GSW v1.4, NASADEM, Google Open Buildings v3. Verify citations before printing the deck — and put the bibliography ON the deck. Juries reward shown work.*
