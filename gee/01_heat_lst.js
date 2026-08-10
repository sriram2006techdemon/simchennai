// SimChennai — Script 1: HEAT map (Land Surface Temperature)
// Where to run: https://code.earthengine.google.com (free Google account)
// What it does, simply: takes every clear summer satellite photo of Chennai
// from 2023-2025 (Landsat 8 thermal camera), converts to °C, takes the
// middle value per pixel, and saves one clean heat map to your Drive.

var aoi = ee.Geometry.Rectangle([80.10, 12.88, 80.32, 13.20]); // Chennai box

var lst = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2')
  .filterBounds(aoi)
  .filterDate('2023-01-01', '2025-06-30')
  .filter(ee.Filter.calendarRange(3, 6, 'month'))   // hot months: Mar-Jun
  .filter(ee.Filter.lt('CLOUD_COVER', 10))
  .map(function (img) {
    // NASA's official recipe: raw thermal band -> Kelvin -> Celsius
    return img.select('ST_B10')
      .multiply(0.00341802).add(149.0).subtract(273.15)
      .rename('lst_c')
      .copyProperties(img, ['system:time_start']);
  })
  .median()
  .clip(aoi);

// Look at it before exporting
Map.centerObject(aoi, 11);
Map.addLayer(lst, { min: 28, max: 42, palette: ['blue', 'yellow', 'red'] }, 'Chennai heat °C');

// Save to Google Drive as a GeoTIFF (about 100 m per pixel)
Export.image.toDrive({
  image: lst,
  description: 'simchennai_lst',
  region: aoi,
  scale: 100,
  maxPixels: 1e9
});
