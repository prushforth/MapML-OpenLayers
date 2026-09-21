import { expect, test } from '@playwright/test';
import { isVisibleTests } from './helpers/isVisible.js';

/**
 * Phase 5 features slice. Verifies static inline `<map-feature>` rendering:
 * each feature's `<map-geometry>` is parsed into an `ol/Feature` on its
 * `<map-layer>`'s `MapFeatureLayer` (an `ol/layer/Vector`), and the layer's
 * derived extent unions those feature bounds (the `_mapmlvectors` branch).
 *
 * Geometry is parsed to PCRS = the view projection, so GCRS-declared features
 * are round-trippable without hard-coded projected magic numbers.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/feature.html', { waitUntil: 'load' });
  // Wait until the feature layer has received all four static features.
  await page.waitForFunction(() => {
    const layer = document.querySelector('#feature-layer');
    return layer?._mapmlvectors?.getSource().getFeatures().length === 4;
  });
});

test('feature custom elements are defined', async ({ page }) => {
  const defined = await page.evaluate(() =>
    ['map-feature', 'map-geometry', 'map-properties', 'map-span'].every((n) =>
      Boolean(customElements.get(n))
    )
  );
  expect(defined).toBe(true);
});

test('each map-feature parses to an ol/Feature of the right geometry type', async ({
  page
}) => {
  const types = await page.evaluate(() => {
    const layer = document.querySelector('#feature-layer');
    const byId = {};
    for (const f of layer._mapmlvectors.getSource().getFeatures()) {
      byId[f._featureEl.id] = f.getGeometry().getType();
    }
    return byId;
  });
  expect(types).toEqual({
    pt: 'Point',
    line: 'LineString',
    poly: 'Polygon',
    multipt: 'MultiPoint'
  });
});

test('a GCRS point round-trips to its declared coordinates', async ({
  page
}) => {
  // #pt declares gcrs "-75 45"; PCRS coords unproject back to lon/lat.
  const lonlat = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const layer = document.querySelector('#feature-layer');
    const feat = layer._mapmlvectors
      .getSource()
      .getFeatures()
      .find((f) => f._featureEl.id === 'pt');
    const [x, y] = feat.getGeometry().getCoordinates();
    const proj = window.M[viewer.projection];
    const ll = proj.unproject({ x, y });
    return { lon: ll.lng, lat: ll.lat };
  });
  expect(lonlat.lon).toBeCloseTo(-75, 5);
  expect(lonlat.lat).toBeCloseTo(45, 5);
});

test('the feature layer is added to the map-layer group and is visible', async ({
  page
}) => {
  const info = await page.evaluate(() => {
    const layer = document.querySelector('#feature-layer');
    const group = layer._layerGroup;
    const inGroup = group
      .getLayers()
      .getArray()
      .includes(layer._mapmlvectors);
    return { inGroup, visible: layer._mapmlvectors.getVisible() };
  });
  expect(info.inGroup).toBe(true);
  expect(info.visible).toBe(true);
});

test('layer.extent unions feature bounds (the _mapmlvectors branch)', async ({
  page
}) => {
  // #feature-layer has no meta/extent, so its whole extent comes from features.
  const extent = await page.evaluate(
    () => document.querySelector('#feature-layer').extent
  );
  expect(extent).not.toBeNull();
  // GCRS features span lon [-100, 40], lat [-40, 50]; the derived gcrs corners
  // must bracket that envelope.
  expect(extent.topLeft.gcrs.horizontal).toBeCloseTo(-100, 4);
  expect(extent.bottomRight.gcrs.horizontal).toBeCloseTo(40, 4);
  expect(extent.topLeft.gcrs.vertical).toBeCloseTo(50, 4);
  expect(extent.bottomRight.gcrs.vertical).toBeCloseTo(-40, 4);
});

test('feature zoom bounds honour min/max attributes', async ({ page }) => {
  // #pcrs-poly declares zoom=2 min=1 max=8.
  const zoom = await page.evaluate(
    () => document.querySelector('#pcrs-layer').extent.zoom
  );
  expect(zoom.minZoom).toBe(1);
  expect(zoom.maxZoom).toBe(8);
  expect(zoom.minNativeZoom).toBe(2);
  expect(zoom.maxNativeZoom).toBe(2);
});

// Ported from MapML.js MapFeatureLayer._validateRendering / geometry
// _checkRender: a feature outside its own min/max is not rendered at all, it
// is not merely disabled in the layer control.
test('a feature out of its zoom range stops rendering', async ({ page }) => {
  const state = () =>
    page.evaluate(() => {
      const layer = document.querySelector('#pcrs-layer');
      return {
        rendered: layer._mapmlvectors.getSource().getFeatures().length,
        retained: layer._mapmlvectors._features.length
      };
    });
  const zoomTo = (z) =>
    page
      .locator('mapml-viewer')
      .evaluate((m, zoom) => m.zoomTo(45, -75, zoom), z);

  await zoomTo(4);
  await expect.poll(state).toEqual({ rendered: 1, retained: 1 });

  // z10 is past the feature's max=8: the ol/Feature leaves the source (so it
  // also leaves hit-testing and the feature index) but is retained for bounds.
  await zoomTo(10);
  await expect.poll(state).toEqual({ rendered: 0, retained: 1 });

  await zoomTo(4);
  await expect.poll(state).toEqual({ rendered: 1, retained: 1 });
});

// Ported from MapML.js `isVisible.test('featureLayer.html', 5, 2)`: the
// <map-feature min=1 max=8> layer drops out of zoom range above z8.
isVisibleTests({
  layerSelector: '#pcrs-layer',
  lat: 45,
  lon: -75,
  zoomOk: 4,
  zoomIn: 10
});
