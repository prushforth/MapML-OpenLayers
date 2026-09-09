import { expect, test } from '@playwright/test';

/**
 * Phase 11 `<map-tile>` — the real GeoServer "Spearfish" composite (use case 1)
 * in its full form: a REMOTE `<map-layer src>` whose fetched document holds a
 * `<map-extent>` with a `<map-link rel="features">`, whose response INTERLEAVES
 * a `<map-tile>` run (the sfdem raster mosaic) with `<map-feature>`s (streams,
 * archsites — pcrs coordinates). Proves the position-keyed registry works when
 * the templated link is itself nested inside the remote layer's shadow root.
 *
 * Hermetic reproduction of the localhost:8080 GeoServer scenario against local
 * fixtures (data-URI tiles, no network); asserts native OpenLayers + DOM state.
 */

// Resolve the rel=features link, which lives in the remote layer's shadow root.
function featuresLinkReady() {
  const layer = document.querySelector('map-layer');
  const link = layer?.shadowRoot?.querySelector('map-link[rel=features]');
  return Boolean(
    link?.shadowRoot &&
      link.shadowRoot.querySelectorAll('map-tile').length > 0 &&
      link.shadowRoot.querySelectorAll('map-feature').length > 0
  );
}

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/spearfish.html', { waitUntil: 'load' });
  await page.waitForFunction(featuresLinkReady);
});

test('the remote layer grafts its extent + rel=features link into its shadow root', async ({
  page
}) => {
  const state = await page.evaluate(() => {
    const layer = document.querySelector('map-layer');
    const link = layer.shadowRoot.querySelector('map-link[rel=features]');
    return {
      extents: layer.shadowRoot.querySelectorAll('map-extent').length,
      title: layer.label,
      tiles: link.shadowRoot.querySelectorAll('map-tile').length,
      features: link.shadowRoot.querySelectorAll('map-feature').length
    };
  });
  expect(state.extents).toBe(1);
  expect(state.title).toBe('Spearfish');
  expect(state.tiles).toBe(4);
  expect(state.features).toBe(2);
});

test('the group holds a tile run then a feature run in DOM z-order', async ({
  page
}) => {
  const layers = await page.evaluate(() => {
    const link = document
      .querySelector('map-layer')
      .shadowRoot.querySelector('map-link[rel=features]');
    return link._featuresLayer
      .getLayer()
      .getLayers()
      .getArray()
      .map((l) => ({
        kind: l._mapTiles ? 'tile' : l._features ? 'feature' : 'other',
        zIndex: l.getZIndex(),
        tileCount: l._mapTiles ? l._mapTiles.length : undefined,
        featureCount: l._features ? l._features.length : undefined
      }))
      .sort((a, b) => a.zIndex - b.zIndex);
  });
  expect(layers).toHaveLength(2);
  expect(layers[0].kind).toBe('tile');
  expect(layers[0].zIndex).toBe(1);
  expect(layers[0].tileCount).toBe(4);
  expect(layers[1].kind).toBe('feature');
  expect(layers[1].zIndex).toBe(2);
  expect(layers[1].featureCount).toBe(2);
});

test('the link registry has one entry per run position', async ({ page }) => {
  const positions = await page.evaluate(() => {
    const link = document
      .querySelector('map-layer')
      .shadowRoot.querySelector('map-link[rel=features]');
    return [...link._layerRegistry.keys()].sort((a, b) => a - b);
  });
  expect(positions).toEqual([1, 2]);
});

test('the tile layer resolves the sfdem mosaic cells to their src', async ({
  page
}) => {
  const resolved = await page.evaluate(() => {
    const link = document
      .querySelector('map-layer')
      .shadowRoot.querySelector('map-link[rel=features]');
    const src = link._featuresLayer
      .getLayer()
      .getLayers()
      .getArray()
      .find((l) => l._mapTiles)
      .getSource();
    return {
      present: typeof src.getTileUrlFunction()([13, 1734, 2964]) === 'string',
      absent: src.getTileUrlFunction()([13, 9, 9])
    };
  });
  expect(resolved.present).toBe(true);
  expect(resolved.absent).toBeFalsy();
});

test('the grafted pcrs features render into the feature layer', async ({
  page
}) => {
  const count = await page.evaluate(() => {
    const link = document
      .querySelector('map-layer')
      .shadowRoot.querySelector('map-link[rel=features]');
    const featureLayer = link._featuresLayer
      .getLayer()
      .getLayers()
      .getArray()
      .find((l) => l._features);
    return featureLayer.getSource().getFeatures().length;
  });
  expect(count).toBe(2);
});

test('a large author-CSS point radius is not honoured (fixed marker size)', async ({
  page
}) => {
  // .capitals-r1-s1{r:48} — GeoServer's value. MapML.js draws a fixed-size
  // point marker and ignores `r`, so the resolved CircleStyle stays at the
  // default radius rather than blowing up to 48.
  const radius = await page.evaluate(() => {
    const link = document
      .querySelector('map-layer')
      .shadowRoot.querySelector('map-link[rel=features]');
    const featureLayer = link._featuresLayer
      .getLayer()
      .getLayers()
      .getArray()
      .find((l) => l._features);
    const point = featureLayer
      .getSource()
      .getFeatures()
      .find((f) => f.getGeometry().getType() === 'Point');
    return point.getStyle().getImage().getRadius();
  });
  expect(radius).toBe(6);
});

test('the fixed-zoom mosaic renders at a different map zoom (single-res grid)', async ({
  page
}) => {
  // The <map-tile>s are zoom 13 but the map may sit at another integer zoom.
  // The source uses a single-resolution grid at the tiles' native zoom, so OL
  // requests those cells (grid z 0) and scales them at any view resolution —
  // rather than only when the view's tile-z equals 13 (the old blank-tile bug).
  const info = await page.evaluate(() => {
    const crs = window.M.OSMTILE;
    const link = document
      .querySelector('map-layer')
      .shadowRoot.querySelector('map-link[rel=features]');
    const src = link._featuresLayer
      .getLayer()
      .getLayers()
      .getArray()
      .find((l) => l._mapTiles)
      .getSource();
    const grid = src.getTileGrid();
    const res11 = crs.options.resolutions[11];
    const res15 = crs.options.resolutions[15];
    return {
      resolutionCount: grid.getResolutions().length,
      nativeRes: grid.getResolutions()[0],
      expectedNativeRes: crs.options.resolutions[13],
      zAtZoom11: grid.getZForResolution(res11),
      zAtZoom15: grid.getZForResolution(res15),
      resolvesCell:
        typeof src.getTileUrlFunction()([0, 1734, 2964]) === 'string'
    };
  });
  // One level, at zoom 13's resolution; every view resolution maps to it.
  expect(info.resolutionCount).toBe(1);
  expect(info.nativeRes).toBe(info.expectedNativeRes);
  expect(info.zAtZoom11).toBe(0);
  expect(info.zAtZoom15).toBe(0);
  expect(info.resolvesCell).toBe(true);
});
