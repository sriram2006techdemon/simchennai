// SimChennai — Script 2: the LAKE LEDGER (30 years of water history)
// What it does, simply: the JRC Global Surface Water dataset already watched
// every pixel of Earth since 1984 and marked "water / not water" per year.
// This script cuts out Chennai for each year and saves the yearly water maps,
// plus a table of how many hectares of water existed each year.

var aoi = ee.Geometry.Rectangle([80.10, 12.88, 80.32, 13.20]);
var gsw = ee.ImageCollection('JRC/GSW1_4/YearlyHistory');

// One water map per year, 1991-2021
var years = ee.List.sequence(1991, 2021);

years.getInfo().forEach(function (y) {
  var img = gsw.filter(ee.Filter.eq('year', y)).first()
    .select('waterClass').gte(2)      // 2 = seasonal water, 3 = permanent
    .selfMask().clip(aoi);
  Export.image.toDrive({
    image: img,
    description: 'simchennai_water_' + y,
    region: aoi, scale: 30, maxPixels: 1e9
  });
});

// Bonus: total water area per year (the ledger numbers)
var table = ee.FeatureCollection(years.map(function (y) {
  var img = gsw.filter(ee.Filter.eq('year', y)).first()
    .select('waterClass').gte(2).selfMask().clip(aoi);
  var ha = img.multiply(ee.Image.pixelArea()).divide(10000)
    .reduceRegion({ reducer: ee.Reducer.sum(), geometry: aoi, scale: 30, maxPixels: 1e9 });
  return ee.Feature(null, { year: y, water_ha: ha.get('waterClass') });
}));
Export.table.toDrive({ collection: table, description: 'simchennai_lake_ledger', fileFormat: 'CSV' });
