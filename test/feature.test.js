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
  // GCRS features span lon [-100, 40], lat [-40, 50], but #pt is a lone
  // <map-point>, whose extent is a tile-sized box centred on the point (see
  // below), so at its zoom=2 it pushes the envelope west to lon -120 and north
  // to lat ~68.6.
  expect(extent.topLeft.gcrs.horizontal).toBeCloseTo(-120, 4);
  expect(extent.bottomRight.gcrs.horizontal).toBeCloseTo(40, 4);
  expect(extent.topLeft.gcrs.vertical).toBeCloseTo(68.6106, 3);
  expect(extent.bottomRight.gcrs.vertical).toBeCloseTo(-40, 4);
});

// Ported from MapML.js map-feature.js `_memoizeExtent`: a feature whose only
// shape is a <map-point> has no area, so its extent defaults to a tile-sized
// box centred on the point, at the feature's render zoom.
test('a lone point feature is a tile wide', async ({ page }) => {
  const box = await page.evaluate(() => {
    const feat = document.querySelector('#pt');
    const layer = document.querySelector('#feature-layer');
    const olFeature = layer._mapmlvectors._features.find(
      (f) => f._featureEl === feat
    );
    const e = feat.extent;
    return {
      width: e.bottomRight.pcrs.horizontal - e.topLeft.pcrs.horizontal,
      height: e.topLeft.pcrs.vertical - e.bottomRight.pcrs.vertical,
      centre: [
        (e.topLeft.pcrs.horizontal + e.bottomRight.pcrs.horizontal) / 2,
        (e.topLeft.pcrs.vertical + e.bottomRight.pcrs.vertical) / 2
      ],
      point: olFeature.getGeometry().getCoordinates(),
      layerBoundsWidth:
        layer._mapmlvectors.layerBounds.max.x -
        layer._mapmlvectors.layerBounds.min.x
    };
  });
  // 256 px at zoom 2 == one tile of OSMTILE PCRS. (Only to within a couple of
  // millimetres: the box is derived through the projection's resolutions
  // table, which is rounded, as it is upstream.)
  const tile = (2 * 20037508.342789244) / Math.pow(2, 2);
  expect(box.width).toBeCloseTo(tile, 1);
  expect(box.height).toBeCloseTo(tile, 1);
  expect(box.centre[0]).toBeCloseTo(box.point[0], 6);
  expect(box.centre[1]).toBeCloseTo(box.point[1], 6);
  // and the feature layer's bounds are computed from that padded extent
  expect(box.layerBoundsWidth).toBeGreaterThan(tile);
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
