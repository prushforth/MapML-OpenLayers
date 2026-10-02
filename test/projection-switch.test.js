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

test('the geographic centre is preserved across the switch', async ({
  page
}) => {
  const before = await page.evaluate(() => {
    const m = document.querySelector('mapml-viewer');
    return { lat: m.lat, lon: m.lon };
  });
  await switchProjection(page, 'CBMTILE');
  const after = await page.evaluate(() => {
    const m = document.querySelector('mapml-viewer');
    return { lat: m.lat, lon: m.lon };
  });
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

/**
 * Holding the scale across a projection change.
 *
 * A zoom level number means a different ground resolution in every projection,
 * so carrying the number across a projection change moves the map. OSMTILE z3
 * is 19567.9 m/px; CBMTILE z3 is 7937.5 m/px — the same number is two and a
 * half times closer in. The contract these tests encode is that the view
 * instead lands on the level in the new projection whose resolution is nearest
 * the one in use, so the map stays where the reader left it.
 *
 * "Nearest" is measured as a ratio (|ln(candidate / current)| smallest), since
 * scale is multiplicative. The worst landing is half the gap between adjacent
 * levels, which depends on the table: OSMTILE steps by exactly two, while
 * CBMTILE's levels were chosen from the scales of the available source map data
 * and step by about 1.7. Neither exceeds a factor of two, so sqrt(2) bounds the
 * landing for this pair.
 */

// The level in `resolutions` whose scale is nearest `target`, by ratio.
function nearestResolution(resolutions, target) {
  return resolutions.reduce((best, r) =>
    Math.abs(Math.log(r / target)) < Math.abs(Math.log(best / target)) ? r : best
  );
}

async function viewState(page) {
  return page.evaluate(() => {
    const view = document.querySelector('mapml-viewer')._map.getView();
    return { resolution: view.getResolution(), zoom: Math.round(view.getZoom()) };
  });
}

async function zoomToLevel(page, zoom) {
  await page.evaluate((z) => {
    const m = document.querySelector('mapml-viewer');
    m.zoomTo(m.lat, m.lon, z);
  }, zoom);
  await page.waitForTimeout(300);
}

test('a projection change lands on the nearest matching scale', async ({
  page
}) => {
  await zoomToLevel(page, 3);
  const before = await viewState(page);
  await switchProjection(page, 'CBMTILE');
  const after = await viewState(page);

  const cbmtile = await page.evaluate(
    () => window.M.CBMTILE.options.resolutions
  );
  expect(after.resolution).toBeCloseTo(
    nearestResolution(cbmtile, before.resolution),
    3
  );
});

test('the scale is held to within half a level across the switch', async ({
  page
}) => {
  for (const zoom of [3, 5, 8]) {
    await zoomToLevel(page, zoom);
    const before = await viewState(page);
    await switchProjection(page, 'CBMTILE');
    const after = await viewState(page);
    expect(after.resolution / before.resolution).toBeLessThan(Math.SQRT2);
    expect(after.resolution / before.resolution).toBeGreaterThan(1 / Math.SQRT2);
    await switchProjection(page, 'OSMTILE');
  }
});

test('the zoom number gives way to the scale when the two disagree', async ({
  page
}) => {
  // OSMTILE z3 (19567.9 m/px) is nearest CBMTILE z1 (22489.6), not CBMTILE z3.
  await zoomToLevel(page, 3);
  await switchProjection(page, 'CBMTILE');
  expect((await viewState(page)).zoom).toBe(1);
});

