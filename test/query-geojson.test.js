import { expect, test } from '@playwright/test';

/**
 * GeoJSON query slice. Ported from MapML.js
 * `test/e2e/layers/queryGeoJSON.test.js` (+ `queryGeoJSON.html` and the
 * `data/query/geojson*` responses served by `test/server.js`), asserting native
 * OpenLayers + DOM state instead of Leaflet internals.
 *
 * A single layer exposes five queryable extents, each returning GeoJSON in a
 * different flavour on a map click. The map-level `QueryHandler` fetches them
 * all, converts each response with `M.geojson2mapml`, and aggregates the
 * resulting `<map-feature>`s (with their `cs`/`zoom`/`projection` metas) onto
 * `viewer._queryHandler._features`, showing a paginated popup (`1/5`).
 *
 * The five responses mirror the upstream fixtures + their (sometimes wrong)
 * content types, exercising the `application/geo+json`, `application/json` and
 * non-standard `application/geojson` branches, the crs-member + magnitude
 * projected-coordinate heuristics, and null-geometry click-point synthesis.
 */

const CRS84_POLYGON = JSON.stringify({
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-75.72, 45.42],
            [-75.68, 45.42],
            [-75.68, 45.38],
            [-75.72, 45.38],
            [-75.72, 45.42]
          ]
        ]
      }
    }
  ]
});

const PROJECTED_WITH_CRS = JSON.stringify({
  type: 'FeatureCollection',
  crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::3978' } },
  features: [
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [1826324, -230839] },
      properties: { name: 'Test Point with CRS', value: 42 }
    }
  ]
});

const PROJECTED_NO_CRS = JSON.stringify({
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [1826324, -230839] },
      properties: { name: 'Test Point projected no CRS', value: 99 }
    }
  ]
});

const NULL_GEOMETRY = JSON.stringify({
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: null,
      properties: {
        Source: 'PIEN',
        Ordre: '4',
        Superficie: '286350.56',
        Shape: 'Polygon'
      }
    }
  ]
});

const GEOJSON_POINT = JSON.stringify({
  type: 'FeatureCollection',
  features: [
    {
      id: '1535.115.1',
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [-139.12777777777777, 64.04305555555555]
      },
      properties: { CURRENT_FLAG: 'Y' }
    }
  ]
});

// Serve each queryable extent's response with the (sometimes non-standard)
// content type used by the upstream `test/server.js`.
const ROUTES = [
  ['**/data/query/geojsonFeature*', 'application/geo+json', CRS84_POLYGON],
  ['**/data/query/geojsonProjectedWithCrs*', 'application/json', PROJECTED_WITH_CRS],
  ['**/data/query/geojsonProjectedNoCrs*', 'application/json', PROJECTED_NO_CRS],
  ['**/data/query/geojsonNullGeometry*', 'application/geo+json', NULL_GEOMETRY],
  ['**/data/query/geojsonErroneousMediaType*', 'application/geojson', GEOJSON_POINT]
];

test.beforeEach(async ({ page }) => {
  for (const [pattern, contentType, body] of ROUTES) {
    await page.route(pattern, (route) =>
      route.fulfill({ status: 200, contentType, body })
    );
  }
  await page.goto('/test/fixtures/query-geojson.html', { waitUntil: 'load' });
  // Ready once every query link has upgraded (shadow root + parsed vars).
  await page.waitForFunction(() => {
    const viewer = document.querySelector('mapml-viewer');
    const links = document.querySelectorAll('map-link[rel=query]');
    return (
      Boolean(viewer?.map) &&
      links.length === 5 &&
      [...links].every((l) => l.shadowRoot && l._templateVars)
    );
  });
});

// Dispatch a real `singleclick` at the map centre; synthetic mouse coordinates
// are unreliable in this environment, so drive OpenLayers' events directly.
async function clickCentre(page) {
  await page.evaluate(() => {
    const map = document.querySelector('mapml-viewer').map;
    const coordinate = map.getView().getCenter();
    const pixel = map.getPixelFromCoordinate(coordinate);
    map.dispatchEvent({
      type: 'singleclick',
      coordinate,
      pixel,
      originalEvent: new MouseEvent('click')
    });
  });
}

function popupHidden(page) {
  return page.evaluate(() => {
    const el = document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-popup');
    return el.hidden;
  });
}

// Read the aggregated queried <map-feature>s and pull out the fields the
// upstream test asserts on (a matcher picks the feature from each response).
function queriedFeatures(page) {
  return page.evaluate(() => {
    const features =
      document.querySelector('mapml-viewer')._queryHandler._features || [];
    return features.map((f) => {
      const props = f.querySelector('map-properties');
      const cs = (f.meta || []).find((m) => m.getAttribute('name') === 'cs');
      return {
        html: props ? props.innerHTML : '',
        cs: cs ? cs.getAttribute('content') : null,
        hasPolygon: f.querySelector('map-polygon') !== null,
        hasPoint: f.querySelector('map-geometry map-point') !== null,
        hasTable: f.querySelector('map-properties table') !== null
      };
    });
  });
}

test('a query returns features from all five GeoJSON extents', async ({
  page
}) => {
  await clickCentre(page);
  await expect.poll(() => popupHidden(page)).toBe(false);
  const count = await page.evaluate(
    () =>
      document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.mapml-feature-count')?.textContent
  );
  expect(count).toBe('1/5');
});

test('a standard CRS:84 GeoJSON feature has cs meta set to gcrs', async ({
  page
}) => {
  await clickCentre(page);
  await expect.poll(() => popupHidden(page)).toBe(false);
  const features = await queriedFeatures(page);
  const polygon = features.find((f) => f.hasPolygon);
  expect(polygon?.cs).toBe('gcrs');
});

test('a GeoJSON with explicit crs member has cs meta set to pcrs', async ({
  page
}) => {
  await clickCentre(page);
  await expect.poll(() => popupHidden(page)).toBe(false);
  const features = await queriedFeatures(page);
  const f = features.find((x) => x.html.includes('Test Point with CRS'));
  expect(f?.cs).toBe('pcrs');
});

test('a GeoJSON with projected coordinates but no crs member has cs meta pcrs via magnitude heuristic', async ({
  page
}) => {
  await clickCentre(page);
  await expect.poll(() => popupHidden(page)).toBe(false);
  const features = await queriedFeatures(page);
  const f = features.find((x) =>
    x.html.includes('Test Point projected no CRS')
  );
  expect(f?.cs).toBe('pcrs');
});

test('a GeoJSON null geometry is rendered as a properties table with a synthesized click-point', async ({
  page
}) => {
  await clickCentre(page);
  await expect.poll(() => popupHidden(page)).toBe(false);
  const features = await queriedFeatures(page);
  const f = features.find((x) => x.html.includes('PIEN'));
  expect(f).toBeTruthy();
  expect(f.hasTable).toBe(true);
  expect(f.hasPoint).toBe(true);
});

test('a GeoJSON served with the non-standard application/geojson media type is handled as GeoJSON', async ({
  page
}) => {
  await clickCentre(page);
  await expect.poll(() => popupHidden(page)).toBe(false);
  const features = await queriedFeatures(page);
  const f = features.find((x) => x.html.includes('CURRENT_FLAG'));
  expect(f).toBeTruthy();
  expect(f.hasTable).toBe(true);
  expect(f.hasPoint).toBe(true);
});
