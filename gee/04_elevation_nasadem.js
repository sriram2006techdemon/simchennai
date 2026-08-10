// SimChennai — Script 4: ELEVATION (where water pools)
// What it does, simply: NASA measured the height of every 30 m of ground
// from the Space Shuttle (NASADEM). Low ground = where rain collects.
// This becomes the game's flood physics.

var aoi = ee.Geometry.Rectangle([80.10, 12.88, 80.32, 13.20]);
var dem = ee.Image('NASA/NASADEM_HGT/001').select('elevation').clip(aoi);

Map.centerObject(aoi, 11);
Map.addLayer(dem, { min: 0, max: 40, palette: ['#052e6b', '#2d9d3a', '#e8d06c', '#8b5a2b'] }, 'Elevation (m)');

Export.image.toDrive({
  image: dem, description: 'simchennai_elevation',
  region: aoi, scale: 30, maxPixels: 1e9
});

// Also grab population (for the "people cooled" score):
var pop = ee.ImageCollection('WorldPop/GP/100m/pop')
  .filter(ee.Filter.eq('country', 'IND'))
  .filter(ee.Filter.eq('year', 2020)).first().clip(aoi);
Export.image.toDrive({
  image: pop, description: 'simchennai_population',
  region: aoi, scale: 100, maxPixels: 1e9
});
