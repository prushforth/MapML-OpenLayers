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
 * `msi-tiles-osmtile.mapml` (datacube Mean Sea Ice), asserting native
 * OpenLayers state and the intercepted request URLs.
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

test('the tile source uses a tileUrlFunction (not a static url template)', async ({
  page
}) => {
  const usesFn = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=tile]');
    const url = link._layer.getSource().getUrls();
    // XYZ built from a tileUrlFunction has no `url`/`urls` set.
    return url === null || url === undefined;
  });
  expect(usesFn).toBe(true);
});

test('each tile URL resolves its BBOX corners and the selected TIME', async () => {
  await expect.poll(() => requestedUrls.length).toBeGreaterThan(0);
  const url = new URL(requestedUrls[0]);
  const params = url.searchParams;
  // No placeholder survives.
  expect(requestedUrls[0]).not.toContain('{');
  const bbox = params.get('BBOX').split(',').map(Number);
  expect(bbox).toHaveLength(4);
  expect(bbox.every((n) => Number.isFinite(n))).toBe(true);
  // minx < maxx and miny < maxy for a well-formed WMS 1.3.0 EPSG:3857 BBOX.
  expect(bbox[0]).toBeLessThan(bbox[2]);
  expect(bbox[1]).toBeLessThan(bbox[3]);
  expect(params.get('TIME')).toBe('2000-08-15T00:00:00Z');
});

test('the tileUrlFunction returns distinct BBOXes for distinct tiles', async ({
  page
}) => {
  const [bboxA, bboxB] = await page.evaluate(() => {
    const source = document
      .querySelector('map-link[rel=tile]')
      ._layer.getSource();
    const fn = source.getTileUrlFunction();
    const bboxOf = (u) =>
      new URL(u, location.origin).searchParams.get('BBOX');
    return [bboxOf(fn([2, 0, 1])), bboxOf(fn([2, 1, 1]))];
  });
  expect(bboxA).not.toBe(bboxB);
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
