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
        tileCount: l._mapTiles ? l._mapTiles.length : undefined,
        featureCount: l._features ? l._features.length : undefined
      }));
  });
  expect(layers).toHaveLength(2);
  // Render order is the group's collection order, kept in DOM/parse order.
  expect(layers[0].kind).toBe('tile');
  expect(layers[0].tileCount).toBe(4);
  expect(layers[1].kind).toBe('feature');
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

test('the mosaic is drawn at the level the rounded map zoom names', async ({
  page
}) => {
  // As in MapML.js, a <map-tile> is drawn only at the map zoom equal to its
  // own (cross-port layers/staticTileLayer). OL's view zoom is continuous, so
  // the source's grid level must be Math.round(zoom), the zoom the rel=features
  // request carries, else between about x.41 and x.5 the response's tiles
  // would be looked for one level up and not drawn.
  const info = await page.evaluate(() => {
    const crs = window.M.OSMTILE;
    const viewer = document.querySelector('mapml-viewer');
    const view = viewer._map.getView();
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
    const levelAt = (zoom) =>
      grid.getZForResolution(view.getResolutionForZoom(zoom), src.zDirection);
    const url = src.getTileUrlFunction();
    return {
      resolutionCount: grid.getResolutions().length,
      expectedResolutionCount: crs.options.resolutions.length,
      levels: [12.45, 12.55, 13.45].map(levelAt),
      atOwnZoom: typeof url([13, 1734, 2964]) === 'string',
      atOtherZooms: [url([12, 1734, 2964]), url([14, 1734, 2964])]
    };
  });
  expect(info.resolutionCount).toBe(info.expectedResolutionCount);
  expect(info.levels).toEqual([12, 13, 13]);
  expect(info.atOwnZoom).toBe(true);
  expect(info.atOtherZooms).toEqual([undefined, undefined]);
});
