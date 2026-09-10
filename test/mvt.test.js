import { expect, test } from '@playwright/test';

/**
 * Phase 11 vector tiles — `<map-link rel="tile"
 * type="application/vnd.mapbox-vector-tile">` (XYZ MVT).
 *
 * Ported from MapML.js `templatedPMTilesMVTLayer.test.js` (the `{z}/{x}/{y}.mvt`
 * half), asserting native OpenLayers state: an `ol/layer/VectorTile` on a plain
 * `ol/source/VectorTile` + `ol/format/MVT`, styled through `ol-mapbox-style`
 * from a MapML-MapLibre style-JSON stylesheet. The tref's author-named
 * `<map-input>` variables are rewritten to OL `{z}/{x}/{y}`.
 *
 * Fixture: test/fixtures/mvt.html — vendored GeoServer Spearfish z11 tiles +
 * test/fixtures/mvt-style.json.
 */

function mvtLayerReady() {
  const link = document
    .querySelector('mapml-viewer')
    ?.querySelector('map-link[rel=tile]');
  return Boolean(link && link._pmtilesLayer && link._layer);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/mvt.html', { waitUntil: 'load' });
  await page.waitForFunction(mvtLayerReady);
});

test('the MVT link builds an ol/layer/VectorTile on ol/source/VectorTile + MVT', async ({
  page
}) => {
  const state = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const extent = viewer.querySelector('map-extent');
    const link = viewer.querySelector('map-link[rel=tile]');
    const layer = link._layer;
    const source = layer.getSource();
    return {
      sourceName: source.constructor.name,
      isPMTiles: source.constructor.name.includes('PMTiles'),
      urls: source.getUrls(),
      hasStyleFn: typeof layer.getStyle() === 'function',
      declutter: layer.getDeclutter(),
      inExtentGroup: extent
        .getLayerGroup()
        .getLayers()
        .getArray()
        .includes(layer)
    };
  });
  expect(state.isPMTiles).toBe(false);
  // author var names (z/x/y here) rewritten to OL {z}/{x}/{y}; tref order kept.
  expect(state.urls.some((u) => u.endsWith('/mvt/{z}/{y}/{x}.mvt'))).toBe(true);
  expect(state.hasStyleFn).toBe(true);
  expect(state.declutter).toBeTruthy();
  expect(state.inExtentGroup).toBe(true);
});

test('ol-mapbox-style applies every style-JSON layer', async ({ page }) => {
  const mapboxLayers = await page.evaluate(() => {
    const link = document
      .querySelector('mapml-viewer')
      .querySelector('map-link[rel=tile]');
    return link._layer.get('mapbox-layers');
  });
  expect(mapboxLayers).toEqual([
    'restricted-fill',
    'restricted-line',
    'streams',
    'roads',
    'bugsites',
    'archsites'
  ]);
});

test('the MVT tiles parse vector features (streams/roads/etc.)', async ({
  page
}) => {
  const featureCount = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const link = viewer.querySelector('map-link[rel=tile]');
    const source = link._layer.getSource();
    return new Promise((resolve) => {
      let max = 0;
      const onEnd = (e) => {
        const features = e.tile.getFeatures ? e.tile.getFeatures() : [];
        if (features.length > max) max = features.length;
      };
      source.on('tileloadend', onEnd);
      source.refresh();
      viewer.map.renderSync();
      setTimeout(() => {
        source.un('tileloadend', onEnd);
        resolve(max);
      }, 5000);
    });
  });
  expect(featureCount).toBeGreaterThan(0);
});
