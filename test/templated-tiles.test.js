import { expect, test } from '@playwright/test';
import { isVisibleTests } from './helpers/isVisible.js';

/**
 * Phase 11 `<map-tile>` — a `<map-link rel="features">` response that
 * INTERLEAVES `<map-tile>` and `<map-feature>` runs (the GeoServer
 * layer-group-with-raster case). The controller's `ol/layer/Group` should hold
 * one position-keyed sub-layer per contiguous run — MapTileLayer for a tile
 * run, MapFeatureLayer for a feature run — preserving DOM z-order.
 *
 * Adapted from MapML.js `test/e2e/layers/templatedFeaturesOrTilesLayer.test.js`,
 * asserting native OpenLayers + DOM state.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/templated-tiles.html', {
    waitUntil: 'load'
  });
  // Ready once the link has grafted its response into its shadow root.
  await page.waitForFunction(() => {
    const link = document.querySelector('map-link[rel=features]');
    return Boolean(
      link?.shadowRoot &&
        link.shadowRoot.querySelectorAll('map-tile').length > 0 &&
        link.shadowRoot.querySelectorAll('map-feature').length > 0
    );
  });
});

test('tiles and features are grafted into the link shadow root', async ({
  page
}) => {
  const state = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=features]');
    return {
      tiles: link.shadowRoot.querySelectorAll('map-tile').length,
      features: link.shadowRoot.querySelectorAll('map-feature').length,
      lightDOMTiles: link.querySelectorAll('map-tile').length
    };
  });
  expect(state.tiles).toBe(3);
  expect(state.features).toBe(2);
  expect(state.lightDOMTiles).toBe(0);
});

test('the group holds one sub-layer per run, tiles tiered below features', async ({
  page
}) => {
  const layers = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=features]');
    return link._featuresLayer
      .getLayer()
      .getLayers()
      .getArray()
      .map((l) => ({
        // MapTileLayer duck-types via _mapTiles; MapFeatureLayer via _features
        kind: l._mapTiles ? 'tile' : l._features ? 'feature' : 'other',
        tileCount: l._mapTiles ? l._mapTiles.length : undefined,
        featureCount: l._features ? l._features.length : undefined
      }));
  });
  expect(layers).toHaveLength(3);
  // Content layers carry no explicit zIndex; render order is the group's
  // collection order. addLayer groups every <map-tile> run at the FRONT (in
  // document order) and appends <map-feature> runs after them, so a raster can
  // never paint over a vector (tile < feature tiering — see
  // TemplatedFeaturesOrTilesLayer.addLayer). DOM runs tile(2), feature(2),
  // tile(1) therefore collapse to tile, tile, feature.
  // first <map-tile> run (2 tiles)
  expect(layers[0].kind).toBe('tile');
  expect(layers[0].tileCount).toBe(2);
  // trailing <map-tile> run (1 tile), hoisted ahead of the feature run
  expect(layers[1].kind).toBe('tile');
  expect(layers[1].tileCount).toBe(1);
  // <map-feature> run (2 features), appended after all tile runs
  expect(layers[2].kind).toBe('feature');
  expect(layers[2].featureCount).toBe(2);
});

test('the link registry has one entry per run position', async ({ page }) => {
  const positions = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=features]');
    return [...link._layerRegistry.keys()].sort((a, b) => a - b);
  });
  expect(positions).toEqual([1, 2, 3]);
});

test('the tile layer resolves each cell to its map-tile src', async ({
  page
}) => {
  const resolved = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=features]');
    const tileLayer = link._featuresLayer
      .getLayer()
      .getLayers()
      .getArray()
      .find((l) => l._mapTiles);
    const src = tileLayer.getSource();
    // col:row:zoom present → its src; absent cell → undefined
    return {
      present: typeof src.getTileUrlFunction()([3, 2, 2]) === 'string',
      absent: src.getTileUrlFunction()([3, 9, 9])
    };
  });
  expect(resolved.present).toBe(true);
  expect(resolved.absent).toBeFalsy();
});

test('panning outside the extent clears the group; returning rebuilds it', async ({
  page
}) => {
  await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const crs = window.M[viewer.projection];
    const p = crs.project({ lng: -140, lat: 45 });
    viewer.map.getView().setCenter([p.x, p.y]);
  });
  await page.waitForFunction(() => {
    const link = document.querySelector('map-link[rel=features]');
    return link._featuresLayer.getLayer().getLayers().getLength() === 0;
  });
  const cleared = await page.evaluate(
    () =>
      document
        .querySelector('map-link[rel=features]')
        ._featuresLayer.getLayer()
        .getLayers()
        .getLength()
  );
  expect(cleared).toBe(0);

  await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const crs = window.M[viewer.projection];
    const p = crs.project({ lng: -75.2202344, lat: 45.505204 });
    viewer.map.getView().setCenter([p.x, p.y]);
  });
  await page.waitForFunction(() => {
    const link = document.querySelector('map-link[rel=features]');
    return link._featuresLayer.getLayer().getLayers().getLength() === 3;
  });
  const restored = await page.evaluate(
    () =>
      document
        .querySelector('map-link[rel=features]')
        ._featuresLayer.getLayer()
        .getLayers()
        .getLength()
  );
  expect(restored).toBe(3);
});

// Ported from MapML.js `isVisible.test('templatedTileLayer.html', 2, 2)`.
isVisibleTests({
  layerSelector: 'map-layer',
  lat: 45.505204,
  lon: -75.2202344,
  zoomOk: 3,
  zoomIn: 12
});
