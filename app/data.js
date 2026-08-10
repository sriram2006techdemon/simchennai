// data.js — the city model.
// This version generates a realistic stand-in grid shaped like Chennai.
// In Week 1 of the real build, this file is REPLACED by exports from
// Google Earth Engine (Landsat LST, NDVI canopy, NASADEM elevation,
// JRC lake history) with the exact same structure — game code untouched.

const CITY = {
  name: "Chennai",
  bounds: { w: 80.10, e: 80.32, s: 12.88, n: 13.20 }, // lon/lat box
  cols: 72, rows: 72
};

// Real lakes & tanks, approximate centres, real-ish 1991 vs 2025 areas (hectares).
// Sources for the real build: JRC Global Surface Water yearly history.
const LAKES = [
  { name: "Pallikaranai Marsh", lat: 12.945, lon: 80.215, a1991: 5500, a2025: 650,  diedFor: "IT corridor + garbage dump" },
  { name: "Velachery Lake",     lat: 12.980, lon: 80.218, a1991: 265,  a2025: 25,   diedFor: "housing + MRTS station" },
  { name: "Porur Lake",         lat: 13.035, lon: 80.155, a1991: 200,  a2025: 130,  diedFor: "encroachment on fringes" },
  { name: "Korattur Lake",      lat: 13.105, lon: 80.185, a1991: 930,  a2025: 430,  diedFor: "industrial sprawl" },
  { name: "Villivakkam Lake",   lat: 13.108, lon: 80.208, a1991: 120,  a2025: 10,   diedFor: "bus depot + housing board" },
  { name: "Adambakkam Lake",    lat: 12.988, lon: 80.203, a1991: 90,   a2025: 12,   diedFor: "residential layouts" },
  { name: "Mogappair Eri",      lat: 13.090, lon: 80.170, a1991: 150,  a2025: 35,   diedFor: "housing board colonies" },
  { name: "Perungudi Wetland",  lat: 12.965, lon: 80.240, a1991: 750,  a2025: 180,  diedFor: "dumpyard + offices" }
];

// --- procedural terrain (stand-in for NASADEM + Landsat) ---
function buildGrid() {
  const { cols, rows, bounds } = CITY;
  const N = cols * rows;
  const elev = new Float32Array(N);     // metres above sea level
  const builtup = new Float32Array(N);  // 0..1 fraction built
  const canopy = new Float32Array(N);   // 0..1 tree cover
  const pop = new Float32Array(N);      // people per cell
  const lakeAt = new Int16Array(N).fill(-1); // index into LAKES if inside 1991 extent

  const rand = mulberry32(42);
  const cx = 0.72, cy = 0.45; // "city centre" (north-east-ish, near old town)

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const x = c / cols, y = r / rows;      // y: 0 = north, 1 = south
      const lon = bounds.w + x * (bounds.e - bounds.w);
      const lat = bounds.n - y * (bounds.n - bounds.s);

      // elevation: rises gently inland (west), low near coast (east) and in the south marsh belt
      let e = 4 + 18 * (1 - x) + 3 * Math.sin(6 * y) + rand() * 2;

      // lakes carve depressions; mark 1991 extents
      for (let L = 0; L < LAKES.length; L++) {
        const lk = LAKES[L];
        const radKm = Math.sqrt(lk.a1991 / 100 / Math.PI); // ha → km²→ radius km
        const dKm = haversineKm(lat, lon, lk.lat, lk.lon);
        if (dKm < radKm) { lakeAt[i] = L; e = Math.min(e, 2.5 + dKm); }
      }
      elev[i] = e;

      // built-up: dense near centre, thins outward; nothing on today's water
      const dCentre = Math.hypot(x - cx, y - cy);
      let b = Math.max(0, 1 - dCentre * 1.8) * (0.55 + rand() * 0.45);
      canopy[i] = Math.max(0.02, 0.30 - b * 0.22 + rand() * 0.08);
      builtup[i] = b;
      pop[i] = Math.round(b * 2500 * (0.6 + rand() * 0.8)); // ~people per 100m-ish cell
    }
  }
  return { elev, builtup, canopy, pop, lakeAt };
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371, d = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * d / 2) ** 2 +
    Math.cos(lat1 * d) * Math.cos(lat2 * d) * Math.sin((lon2 - lon1) * d / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const GRID = buildGrid();
