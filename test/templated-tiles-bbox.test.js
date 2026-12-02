import { expect, test } from '@playwright/test';

/**
 * A `<map-link rel="tile">` whose `tref` is a tiled WMS `GetMap` (per-tile
 * BBOX) with `type="location" axis="easting|northing" units="tilematrix"`
 * corner inputs plus a `<map-select>` variable (`TIME={time}`). The XYZ source
 * must resolve each tile's PCRS corners via a `tileUrlFunction` and substitute
 * the selected value; previously `{txmin}…{time}` passed through literally and
 * the server returned 400.
 *
 * Modelled on the experiments `change-projection/projection-negotiation`
 * `msi-tiles-osmtile.mapml` (datacube Mean Sea Ice), asserting the
 * intercepted request URLs. Each tile's BBOX is tested in mapml-test
 * layers/templatedTileLayer.test.js.
 */

const IMAGE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

let requestedUrls;

test.beforeEach(async ({ page }) => {
  requestedUrls = [];
  await page.route('**/ows/**', (route) => {
    requestedUrls.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: IMAGE_PNG
    });
  });
  await page.goto('/test/fixtures/templated-tiles-bbox.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('map-link[rel=tile]')?._layer)
  );
});

test('each tile URL resolves the selected TIME', async () => {
  await expect.poll(() => requestedUrls.length).toBeGreaterThan(0);
  // No placeholder survives.
  expect(requestedUrls[0]).not.toContain('{');
  expect(new URL(requestedUrls[0]).searchParams.get('TIME')).toBe(
    '2000-08-15T00:00:00Z'
  );
});

test('changing the map-select value redraws tiles with the new TIME', async ({
  page
}) => {
  await expect.poll(() => requestedUrls.length).toBeGreaterThan(0);
  const before = requestedUrls.length;
  await page.evaluate(() => {
    const select = document.querySelector('map-select').htmlselect;
    select.value = '2001-08-15T00:00:00Z';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect.poll(() => requestedUrls.length).toBeGreaterThan(before);
  const latest = requestedUrls[requestedUrls.length - 1];
  expect(new URL(latest).searchParams.get('TIME')).toBe('2001-08-15T00:00:00Z');
});
