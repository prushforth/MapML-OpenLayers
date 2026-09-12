import { expect, test } from '@playwright/test';

/**
 * Live projection switching (Path B). Setting the viewer `projection` attribute
 * must rebuild the OpenLayers View in the new CRS and re-attach every
 * `<map-layer>` so their tile pyramids rebuild, keeping the matching layer
 * enabled and disabling (hiding) the mismatched one — while preserving the
 * geographic centre and zoom level.
 *
 * Ported from the scenario in MapML.js `test/e2e/mapml-viewer` projection
 * switching (attributeChangedCallback `case 'projection'`) and modelled on the
 * experiments `styling/media-queries/match-media/map-projection` demo, asserting
 * native OpenLayers state (`view.getProjection().getCode()`) instead of Leaflet
 * internals.
 */

const IMAGE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

test.beforeEach(async ({ page }) => {
  await page.route('**/osmtile/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: IMAGE_PNG })
  );
  await page.route('**/cbmtile/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: IMAGE_PNG })
  );
  await page.goto('/test/fixtures/projection-switch.html', {
    waitUntil: 'load'
  });
  const map = page.locator('mapml-viewer');
  await map.evaluate((m) => m.whenReady());
  await map.evaluate((m) => m.whenLayersReady());
  await page.waitForTimeout(200);
});

// Set the projection and resolve once the map has re-rendered in it.
async function switchProjection(page, projection) {
  await page.evaluate((proj) => {
    const map = document.querySelector('mapml-viewer');
    return new Promise((resolve) => {
      map.addEventListener('map-projectionchange', () => resolve(), {
        once: true
      });
      map.setAttribute('projection', proj);
    });
  }, projection);
  // map-extent._validateDisabled runs on a 0ms timer after the switch.
  await page.waitForTimeout(200);
}

test('the map starts in the Web Mercator (OSMTILE) projection', async ({
  page
}) => {
  const code = await page.evaluate(() =>
    document.querySelector('mapml-viewer')._map.getView().getProjection().getCode()
  );
  expect(code).toBe('EPSG:3857');
});

test('switching to CBMTILE re-renders the View in the new CRS', async ({
  page
}) => {
  await switchProjection(page, 'CBMTILE');
  const code = await page.evaluate(() =>
    document.querySelector('mapml-viewer')._map.getView().getProjection().getCode()
  );
  // CBMTILE is the Canada LCC projection (EPSG:3978).
  expect(code).toBe('EPSG:3978');
});

test('the geographic centre and zoom are preserved across the switch', async ({
  page
}) => {
  const before = await page.evaluate(() => {
    const m = document.querySelector('mapml-viewer');
    return { lat: m.lat, lon: m.lon, zoom: m.zoom };
  });
  await switchProjection(page, 'CBMTILE');
  const after = await page.evaluate(() => {
    const m = document.querySelector('mapml-viewer');
    return { lat: m.lat, lon: m.lon, zoom: m.zoom };
  });
  expect(after.zoom).toBe(before.zoom);
  expect(after.lat).toBeCloseTo(before.lat, 2);
  expect(after.lon).toBeCloseTo(before.lon, 2);
});

test('the matching layer stays enabled and the mismatched layer is disabled', async ({
  page
}) => {
  await switchProjection(page, 'CBMTILE');
  const cbmtile = page.locator('#cbmtile');
  const osmtile = page.locator('#osmtile');
  await expect(cbmtile).not.toHaveAttribute('disabled', /.*/);
  await expect(osmtile).toHaveAttribute('disabled', '');
});

test('a disabled (mismatched) extent hides its rendered content', async ({
  page
}) => {
  await switchProjection(page, 'CBMTILE');
  const visibilities = await page.evaluate(() => {
    const extentVisible = (layerId) => {
      const extent = document.querySelector(`#${layerId} map-extent`);
      return extent._extentGroup.getVisible();
    };
    return {
      osmtile: extentVisible('osmtile'),
      cbmtile: extentVisible('cbmtile')
    };
  });
  expect(visibilities.cbmtile).toBe(true);
  expect(visibilities.osmtile).toBe(false);
});

test('viewer.matchMedia reflects the new projection', async ({ page }) => {
  await switchProjection(page, 'CBMTILE');
  const matches = await page.evaluate(() => {
    const m = document.querySelector('mapml-viewer');
    return {
      cbmtile: m.matchMedia('(map-projection: CBMTILE)').matches,
      osmtile: m.matchMedia('(map-projection: OSMTILE)').matches
    };
  });
  expect(matches.cbmtile).toBe(true);
  expect(matches.osmtile).toBe(false);
});

test('switching back to OSMTILE restores the original projection and layer state', async ({
  page
}) => {
  await switchProjection(page, 'CBMTILE');
  await switchProjection(page, 'OSMTILE');
  const state = await page.evaluate(() => {
    const m = document.querySelector('mapml-viewer');
    return {
      code: m._map.getView().getProjection().getCode(),
      osmtileDisabled: document.querySelector('#osmtile').hasAttribute('disabled'),
      cbmtileDisabled: document.querySelector('#cbmtile').hasAttribute('disabled')
    };
  });
  expect(state.code).toBe('EPSG:3857');
  expect(state.osmtileDisabled).toBe(false);
  expect(state.cbmtileDisabled).toBe(true);
});

test('re-attaching a styled layer during the switch raises no console error', async ({
  page
}) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // The #features layer carries a <map-style>; its disconnect-time restyle used
  // to read the (now detached) layer's parentElement.projection and throw.
  await switchProjection(page, 'CBMTILE');
  await switchProjection(page, 'OSMTILE');
  expect(errors).toEqual([]);
});
