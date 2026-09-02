import { expect, test } from '@playwright/test';

/**
 * Regression for a WMS `<map-link rel="image">` whose `tref` includes a
 * `<map-select>` variable (e.g. `STYLES={style}`). The select is transcribed
 * to a real `<select>` (`htmlselect`) whose current value substitutes into the
 * request; previously the missing element crashed the image loader with
 * "Cannot read properties of undefined (reading 'value')".
 */

const IMAGE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

let requestedUrls;

test.beforeEach(async ({ page }) => {
  requestedUrls = [];
  await page.route('**/wms/**', (route) => {
    requestedUrls.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: IMAGE_PNG
    });
  });
  await page.goto('/test/fixtures/templated-image-select.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('map-link[rel=image]')?._layer)
  );
});

test('map-select transcribes to a real select exposing the current value', async ({
  page
}) => {
  const value = await page.evaluate(
    () => document.querySelector('map-select').htmlselect?.value
  );
  expect(value).toBe('NFDB_points_by_size');
});

test('the selected style substitutes into the image request', async () => {
  await expect.poll(() => requestedUrls.length).toBeGreaterThan(0);
  const params = new URL(requestedUrls[0]).searchParams;
  expect(params.get('STYLES')).toBe('NFDB_points_by_size');
  expect(Number(params.get('WIDTH'))).toBeGreaterThan(0);
  const bbox = new URL(requestedUrls[0]).searchParams
    .get('BBOX')
    .split(',')
    .map(Number);
  expect(bbox.every((n) => Number.isFinite(n))).toBe(true);
});
