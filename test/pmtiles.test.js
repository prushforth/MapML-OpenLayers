import { expect, test } from '@playwright/test';

/**
 * Phase 11 vector tiles — `<map-link rel="tile" type="application/pmtiles">`.
 *
 * Ported from MapML.js `templatedPMTilesMVTLayer.test.js`, but asserting native
 * OpenLayers state (an `ol/layer/VectorTile` backed by `ol-pmtiles`'
 * `PMTilesVectorSource`, styled through `ol-mapbox-style`) instead of a
 * protomaps-leaflet layer. The stylesheet uses the MapML-MapLibre style-JSON
 * contract (`application/vnd.maplibre-style+json`) rather than MapML.js's
 * `application/pmtiles+stylesheet` ES-module rules.
 *
 * Fixture: test/fixtures/pmtiles.html (the vendored Spearfish Protomaps-schema
 * archive + test/fixtures/pmtiles-style.json).
 */

function pmtilesLayerReady() {
  const link = document
    .querySelector('mapml-viewer')
    ?.querySelector('map-link[rel=tile]');
  return Boolean(link && link._pmtilesLayer && link._layer);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/pmtiles.html', { waitUntil: 'load' });
  await page.waitForFunction(pmtilesLayerReady);
});

test('the tile link builds an ol/layer/VectorTile on a PMTilesVectorSource', async ({
  page
}) => {
  const state = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const extent = viewer.querySelector('map-extent');
    const link = viewer.querySelector('map-link[rel=tile]');
    const layer = link._layer;
    return {
      sourceName: layer.getSource().constructor.name,
      hasStyleFn: typeof layer.getStyle() === 'function',
      declutter: layer.getDeclutter(),
      // the layer is nested in the extent's ol/layer/Group, not the map root
      inExtentGroup: extent
        .getLayerGroup()
        .getLayers()
        .getArray()
        .includes(layer)
    };
  });
  expect(state.sourceName).toContain('PMTiles');
  expect(state.hasStyleFn).toBe(true);
  // OL normalises `declutter: true` to a truthy group id (string), not `true`.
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
  // pmtiles-style.json declares earth/landuse/water/roads/boundaries.
  expect(mapboxLayers).toEqual([
    'earth',
    'landuse',
    'water',
    'roads',
    'boundaries'
  ]);
});

test('the pmtiles archive parses vector features into loaded tiles', async ({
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
      // Force a reload so we deterministically observe the load lifecycle.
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

test('a tile link with no sibling style-JSON stylesheet warns and renders nothing', async ({
  page
}) => {
  const warnings = [];
  page.on('console', (msg) => {
    if (msg.type() === 'warning') warnings.push(msg.text());
  });
  const built = await page.evaluate(async () => {
    const viewer = document.querySelector('mapml-viewer');
    await viewer.whenReady();
    const layer = document.createElement('map-layer');
    layer.setAttribute('label', 'no style');
    layer.setAttribute('checked', '');
    layer.innerHTML =
      '<map-extent units="OSMTILE" checked>' +
      '<map-link rel="tile" type="application/pmtiles" tref="./spearfish.pmtiles"></map-link>' +
      '</map-extent>';
    viewer.appendChild(layer);
    const link = layer.querySelector('map-link[rel=tile]');
    // give the async _applyVectorTile a chance to run
    await new Promise((r) => setTimeout(r, 500));
    return Boolean(link._layer);
  });
  expect(built).toBe(false);
  expect(warnings.some((w) => w.includes('Stylesheet not found'))).toBe(true);
});
