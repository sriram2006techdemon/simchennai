// SimChennai — Script 3: the OBSERVED 2015 flood (not modelled — photographed by radar)
// What it does, simply: ESA's Sentinel-1 satellite uses radar, which sees
// through clouds. Water looks "dark" to radar. We compare a normal November
// image with the flood-week December image: pixels that suddenly went dark
// are flood water. This is evidence, not simulation.

var aoi = ee.Geometry.Rectangle([80.10, 12.88, 80.32, 13.20]);

var s1 = ee.ImageCollection('COPERNICUS/S1_GRD')
  .filterBounds(aoi)
  .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VV'))
  .filter(ee.Filter.eq('instrumentMode', 'IW'))
  .select('VV');

var before = s1.filterDate('2015-11-01', '2015-11-25').median().clip(aoi);
var during = s1.filterDate('2015-12-01', '2015-12-10').min().clip(aoi);

// dark now (< -17 dB) but was normal land before (> -15 dB) = new flood water
var flood = during.lt(-17).and(before.gt(-15)).selfMask();

Map.centerObject(aoi, 11);
Map.addLayer(before, { min: -25, max: 0 }, 'before (Nov 2015)', false);
Map.addLayer(during, { min: -25, max: 0 }, 'during (Dec 2015)', false);
Map.addLayer(flood, { palette: ['#1f6feb'] }, 'FLOOD Dec 2015');

Export.image.toDrive({
  image: flood, description: 'simchennai_flood_2015',
  region: aoi, scale: 30, maxPixels: 1e9
});
