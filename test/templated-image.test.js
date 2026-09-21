import { expect, test } from '@playwright/test';
import { isVisibleTests } from './helpers/isVisible.js';

/**
 * Phase 8 templated-image slice. Adapted from MapML.js
 * `test/e2e/layers/templatedImageLayer.html` (same CBMTILE Toporama scenario),
 * but asserting native OpenLayers + request state instead of Leaflet
 * internals: a `<map-link rel="image">` builds an `ol/layer/Image` whose
 * source loader requests a GetMap-style URL covering the current view, with the
 * author `tref` variables substituted from the view bounds + map pixel size.
 */

// 1×1 transparent PNG so the templated-image request never hits the network.
const IMAGE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

let requestedUrls;

test.beforeEach(async ({ page }) => {
  requestedUrls = [];
  await page.route('**/wms/**', (route) => {
    requestedUrls.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: IMAGE_PNG
    });
  });
  await page.goto('/test/fixtures/templated-image.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('map-link[rel=image]')?._layer)
  );
});

test('the image link creates an ol/layer/Image with a source', async ({
  page
}) => {
  const layer = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=image]');
    return {
      type: link._layer?.constructor?.name,
      hasSource: Boolean(link._layer?.getSource?.()),
      inGroup: link._extent
        .getLayerGroup()
        .getLayers()
        .getArray()
        .includes(link._layer)
    };
  });
  expect(layer.type).toBe('ImageLayer');
  expect(layer.hasSource).toBe(true);
  expect(layer.inGroup).toBe(true);
});

test('the request substitutes the view bounds + pixel size into the tref', async () => {
  await expect.poll(() => requestedUrls.length).toBeGreaterThan(0);
  const url = new URL(requestedUrls[0]);
  const params = url.searchParams;
  // The 500×500 viewer yields integer WIDTH/HEIGHT request sizes.
  expect(Number(params.get('WIDTH'))).toBeGreaterThan(0);
  expect(Number(params.get('HEIGHT'))).toBeGreaterThan(0);
  expect(Number.isInteger(Number(params.get('WIDTH')))).toBe(true);
  // BBOX is minx,miny,maxx,maxy in PCRS metres — four finite numbers, ordered.
  const bbox = params
    .get('BBOX')
    .split(',')
    .map(Number);
  expect(bbox).toHaveLength(4);
  expect(bbox.every((n) => Number.isFinite(n))).toBe(true);
  expect(bbox[2]).toBeGreaterThan(bbox[0]);
  expect(bbox[3]).toBeGreaterThan(bbox[1]);
  // Hidden, non-templated query params survive untouched.
  expect(params.get('CRS')).toBe('EPSG:3978');
  expect(params.get('m4h')).toBe('t');
});

// Ported from MapML.js `isVisible.test('templatedImageLayer.html', 2, 2)`: the
// Toporama layer declares min=4,max=5, so it disables in both directions.
isVisibleTests({
  layerSelector: 'map-layer',
  lat: 53.331,
  lon: -91.667,
  zoomOk: 4,
  zoomIn: 7,
  zoomOut: 3
});
