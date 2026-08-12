// physics.js — EVERY rule of the game, one multiply each, with citations.
// This file is a jury exhibit. Nothing is hidden.

const PHYS = {
  // Trees: +10 percentage points canopy ≈ −0.4°C
  // (Ziter et al., PNAS 2019 — a daytime AIR-temperature study, nonlinear above
  //  ~40% canopy; we linearize it and apply to LST, to be recalibrated on
  //  Chennai's own Landsat pixels in the real-data build)
  TREE_COOL_PER_FRACTION: 4.0,        // °C cooling per 1.0 canopy fraction

  // Cool roofs: ≈ −1.5°C for a fully treated cell
  // (cool-roof literature: Akbari et al. 2009 on albedo benefits; Santamouris
  //  2014 review reports 1.5–2°C peak urban reductions; Ahmedabad pilots
  //  measured 2–5°C indoor reductions)
  ROOF_COOL_PER_FRACTION: 1.5,        // °C per 1.0 treated roof fraction

  // Built-up heating: urban fabric runs hotter than vegetated ground
  BUILTUP_HEAT: 5.0,                  // °C per 1.0 built fraction (UHI literature range 3–7)

  // Lakes cool their surroundings ~1–2°C within a few hundred metres
  // (Sun & Chen 2012 report up to ~1.7°C at the edge; we apply a conservative
  //  1.2°C, feathered to zero at 800 m)
  LAKE_COOL: 1.2, LAKE_COOL_RADIUS_KM: 0.8,

  // A restored lake stores area × operational depth of rain
  LAKE_DEPTH_M: 1.5,                  // conservative mean for Chennai eri tanks

  // Storm drains: a de-silted / rebuilt drain network sharply reduces LOCAL
  // street pooling (GCC's own SWD de-silting drives are premised on this;
  // stand-in coefficient, to be calibrated against ward drain-map data)
  DRAIN_FLOOD_RELIEF: 0.35,           // flood-risk reduction at full drain fix
  COST_DRAIN_PER_CELL: 400000,        // ₹4 lakh per cell: de-silt + micro-drains

  // The measured event: 1 Dec 2015, Tambaram (IMD)
  RAIN_2015_MM: 494,

  BASE_LST: 32.0,                     // summer baseline °C

  // Costs (real order-of-magnitude)
  COST_TREES_PER_HA: 1200000,         // ₹12 lakh/ha Miyawaki-class
  COST_ROOF_PER_CELL: 900000,         // stand-in cost per fully-treated cell (₹300/m² class; grid cells ≈ 16 ha)
  COST_LAKE_PER_HA: 90000,            // ₹90k/ha restoration (dredge/bund class)

  BUDGET: 100000000                   // ₹10 crore
};

// Land surface temperature of one cell (°C)
function cellLST(i, state) {
  let t = PHYS.BASE_LST
    + GRID.builtup[i] * PHYS.BUILTUP_HEAT
    - (GRID.canopy[i] + state.addedCanopy[i]) * PHYS.TREE_COOL_PER_FRACTION
    - state.coolRoof[i] * PHYS.ROOF_COOL_PER_FRACTION
    - state.lakeCool[i] * PHYS.LAKE_COOL;
  return t;
}

// Flood depth proxy for one cell (0..1 risk) for a given rainfall (mm).
// Rule: water pools where elevation is low; live lakes intercept
// area × 1.5 m before their surroundings flood; dead lakebeds flood FIRST
// (the water goes back to where it used to live).
function cellFlood(i, rainMM, state) {
  const e = GRID.elev[i];
  let risk = Math.max(0, (rainMM / PHYS.RAIN_2015_MM) * (1.15 - e / 14));

  // Water does not just sit on low ground — it ARRIVES from upstream. Cells
  // that a lot of land drains through carry far more water than their height
  // alone suggests. GHOST.acc (computed in ghostrivers.js) is exactly that
  // upstream area, so we use it when it is available.
  if (typeof GHOST !== "undefined" && GHOST.acc) {
    const upstream = GHOST.acc[i];
    // log scale: a channel draining 100 cells is not 100× worse than one cell
    risk += Math.min(0.45, Math.log10(Math.max(1, upstream)) * 0.16);
  }
  const L = GRID.lakeAt[i];
  if (L >= 0) {
    // "undo history" counts as all lakes restored — the flood math must
    // change for real, not just the paint on top
    if (state.lakeRestored[L] || state.undone) risk -= 0.9; // restored: it IS the storage
    else risk += 0.35;                                      // dead lakebed: floods first
  }
  risk -= state.interceptShield[i];              // nearby restored storage helps
  risk -= state.addedCanopy[i] * 0.5;            // trees: infiltration credit (TR-55 CN shift)
  risk -= (state.drains ? state.drains[i] : 0) * PHYS.DRAIN_FLOOD_RELIEF; // working drains carry water away
  return Math.max(0, Math.min(1, risk));
}
