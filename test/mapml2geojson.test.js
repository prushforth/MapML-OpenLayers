import { expect, test } from '@playwright/test';

/**
 * Phase 11 GeoJSON API slice: `mapml2geojson`. Ported from MapML.js
 * `test/e2e/geojson/mapml2geojson.test.js`, retargeted to OSMTILE (the port's
 * primary CS). The viewer's CRS is EPSG:3857, so `Util.mapml2geojson` disables
 * coordinate transformation and the authored gcrs `<map-coordinates>` pass
 * through unchanged — the same no-transform path the upstream OSMTILE fixture
 * exercises. Assertions read `layer.mapml2geojson()` / `feature.mapml2geojson()`
 * and the `M.mapml2geojson` public API.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/mapml2geojson.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(
      customElements.get('map-feature') &&
        document.querySelector('[data-testid=point]')?.mapml2geojson
    )
  );
});

const layerJson = (page, testid) =>
  page.evaluate(
    (id) => document.querySelector(`[data-testid=${id}]`).mapml2geojson(),
    testid
  );

test('Point geometry', async ({ page }) => {
  expect(await layerJson(page, 'point')).toEqual({
    type: 'FeatureCollection',
    title: 'Point Geometry',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-75, 45] },
        properties: { prop0: 'This is a Point' }
      }
    ]
  });
});

test('LineString geometry (no properties)', async ({ page }) => {
  expect(await layerJson(page, 'line')).toEqual({
    type: 'FeatureCollection',
    title: 'Line Geometry',
    features: [
      {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [
            [-100, 40],
            [-90, 45],
            [-80, 50]
          ]
        },
        properties: null
      }
    ]
  });
});

test('Polygon geometry with a hole', async ({ page }) => {
  expect(await layerJson(page, 'polygon')).toEqual({
    type: 'FeatureCollection',
    title: 'Polygon Geometry',
    features: [
      {
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [0, 0],
              [10, 0],
              [10, 10],
              [0, 10],
              [0, 0]
            ],
            [
              [2, 2],
              [4, 2],
              [4, 4],
              [2, 4],
              [2, 2]
            ]
          ]
        },
        properties: null
      }
    ]
  });
});

test('MultiPoint geometry', async ({ page }) => {
  const json = await layerJson(page, 'multipoint');
  expect(json.features[0].geometry).toEqual({
    type: 'MultiPoint',
    coordinates: [
      [-75, 45],
      [-76, 46]
    ]
  });
});

test('MultiLineString geometry', async ({ page }) => {
  const json = await layerJson(page, 'multilinestring');
  expect(json.features[0].geometry).toEqual({
    type: 'MultiLineString',
    coordinates: [
      [
        [-100, 40],
        [-90, 45]
      ],
      [
        [-80, 50],
        [-70, 55]
      ]
    ]
  });
});

test('MultiPolygon geometry', async ({ page }) => {
  const json = await layerJson(page, 'multipolygon');
  expect(json.features[0].geometry).toEqual({
    type: 'MultiPolygon',
    coordinates: [
      [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 10],
          [0, 0]
        ]
      ],
      [
        [
          [20, 20],
          [30, 20],
          [30, 30],
          [20, 30],
          [20, 20]
        ]
      ]
    ]
  });
});

test('FeatureCollection: table properties + bbox from <map-meta name="extent">', async ({
  page
}) => {
  const json = await layerJson(page, 'collection');
  expect(json.type).toBe('FeatureCollection');
  expect(json.bbox).toEqual([-10, 50, 10, 30]);
  expect(json.features).toHaveLength(2);
  expect(json.features[0].properties).toEqual({
    name: 'Ottawa',
    country: 'Canada'
  });
  expect(json.features[0].geometry.type).toBe('Polygon');
  expect(json.features[1].properties).toEqual({ prop0: 'This is a Line' });
  expect(json.features[1].geometry.type).toBe('LineString');
});

test('GeometryCollection geometry', async ({ page }) => {
  const json = await layerJson(page, 'geometrycollection');
  expect(json.features[0].geometry).toEqual({
    type: 'GeometryCollection',
    geometries: [
      { type: 'Point', coordinates: [-75, 45] },
      {
        type: 'LineString',
        coordinates: [
          [-100, 40],
          [-90, 45]
        ]
      }
    ]
  });
});

test('a <map-span>-wrapped geometry is unwrapped', async ({ page }) => {
  const json = await layerJson(page, 'wrapped');
  expect(json.features[0].geometry).toEqual({
    type: 'Point',
    coordinates: [-75, 45]
  });
});

test('propertyFunction option maps <map-properties> to a custom object', async ({
  page
}) => {
  const props = await page.evaluate(() => {
    const layer = document.querySelector('[data-testid=point]');
    const json = layer.mapml2geojson({
      propertyFunction: (p) => ({ raw: p.querySelector('h2').textContent })
    });
    return json.features[0].properties;
  });
  expect(props).toEqual({ raw: 'This is a Point' });
});

test('transform:false yields identical output to the default on OSMTILE', async ({
  page
}) => {
  const [def, noTransform] = await page.evaluate(() => {
    const layer = document.querySelector('[data-testid=polygon]');
    return [layer.mapml2geojson(), layer.mapml2geojson({ transform: false })];
  });
  expect(noTransform).toEqual(def);
});

test('feature.mapml2geojson() returns a single Feature', async ({ page }) => {
  const json = await page.evaluate(() =>
    document.querySelector('#pt').mapml2geojson()
  );
  expect(json.type).toBe('Feature');
  expect(json.geometry).toEqual({ type: 'Point', coordinates: [-75, 45] });
  // feature-level strips whitespace (MapML.js parity), unlike layer-level.
  expect(json.properties).toEqual({ prop0: 'ThisisaPoint' });
});

test('M.mapml2geojson public API method exists and works', async ({ page }) => {
  const title = await page.evaluate(() => {
    const layer = document.querySelector('[data-testid=point]');
    return window.M.mapml2geojson(layer).title;
  });
  expect(title).toBe('Point Geometry');
});
