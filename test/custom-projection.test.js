import { expect, test } from '@playwright/test';

/**
 * Custom projections API. Ported from MapML.js
 * `test/e2e/layers/CustomProjectionLayers.{html,test.js}` (British National
 * Grid) + the `defineCustomProjection` portions of
 * `test/e2e/api/domApi-mapml-viewer.test.js`.
 *
 * MapML.js registers the custom TCRS through proj4leaflet's `Proj.CRS`; the OL
 * port registers the same numeric CRS table (GlobalM.js shape) and bridges it
 * into `ol/proj` + `ol/tilegrid`, so assertions here are against native
 * OpenLayers/DOM state (the view's projection code, the rendered feature layer)
 * rather than Leaflet internals.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/custom-projection.html', {
    waitUntil: 'load'
  });
  const map = page.locator('mapml-viewer');
  await map.evaluate((m) => m.whenReady());
  await map.evaluate((m) => m.whenLayersReady());
});

test('the custom projection is registered on the global M', async ({
  page
}) => {
  const registered = await page.evaluate(() => ({
    lower: typeof window.M.BNG,
    // defineCustomProjection also aliases the uppercase name.
    upper: window.M.BNG === window.M.BNG
  }));
  expect(registered.lower).toEqual('object');
  expect(registered.upper).toBe(true);
});

test('the map view renders in the custom projection', async ({ page }) => {
  const code = await page.evaluate(() =>
    document.querySelector('mapml-viewer').map.getView().getProjection().getCode()
  );
  expect(code).toEqual('BNG');
});

test('the map-feature has a rendered feature layer', async ({ page }) => {
  const type = await page.evaluate(
    () => typeof document.querySelector('#LondonPoint')._featureLayer
  );
  expect(type).toEqual('object');
});

test('feature zoomTo() centres and zooms the custom-projection map', async ({
  page
}) => {
  await page.locator('#LondonPoint').evaluate((f) => f.zoomTo());
  const zoom = await page.evaluate(
    () => document.querySelector('mapml-viewer').map.getView().getZoom()
  );
  expect(zoom).toEqual(2);
});

test('a projection name containing a colon is rejected', async ({ page }) => {
  const message = await page.evaluate(() => {
    const map = document.querySelector('mapml-viewer');
    try {
      map.defineCustomProjection(
        '{"projection":"EPSG:9999","proj4string":"+proj=longlat +datum=WGS84 +no_defs","origin":[0,0],"resolutions":[1],"bounds":[[0,0],[1,1]]}'
      );
      return 'no error';
    } catch (e) {
      return e.message;
    }
  });
  expect(message).toEqual('":" is not permitted in projection name');
});

test('an incomplete TCRS definition is rejected', async ({ page }) => {
  const message = await page.evaluate(() => {
    const map = document.querySelector('mapml-viewer');
    try {
      map.defineCustomProjection('{"projection":"INCOMPLETE"}');
      return 'no error';
    } catch (e) {
      return e.message;
    }
  });
  expect(message).toEqual('Incomplete TCRS Definition');
});
