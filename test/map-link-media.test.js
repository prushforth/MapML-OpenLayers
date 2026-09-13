import { expect, test } from '@playwright/test';

/**
 * `<map-link media>` — a media-gated template link toggles its `disabled`
 * state (an observed attribute) as its viewer `matchMedia(query)` matches /
 * unmatches, and re-evaluates on the matcher's `change` event (driven here by
 * zoom changes). A disabled link is never `isVisible()`, so it participates in
 * the extent/layer disabled cascade.
 *
 * Ported from MapML.js test/e2e/elements/map-link/map-link-media.{html,test.js},
 * asserting the native `disabled` attribute state rather than a screenshot.
 *
 * Fixture: test/fixtures/map-link-media.html.
 */

// 1×1 transparent PNG so tile requests never hit the network.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/map-link-media.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
  await page.waitForFunction(
    () => document.querySelector('mapml-viewer')?.extent !== null
  );
});

const link = (page) => page.getByTestId('tile-link');

async function setMedia(page, value) {
  await page.evaluate((v) => {
    document.querySelector('map-link[data-testid="tile-link"]').media = v;
  }, value);
}

async function zoomTo(page, zoom) {
  await page.evaluate((z) => {
    const v = document.querySelector('mapml-viewer');
    v.zoomTo(v.lat, v.lon, z);
  }, zoom);
  await page.waitForFunction(
    (z) => document.querySelector('mapml-viewer').zoom === z,
    zoom
  );
}

test('a link with a matching media query is enabled on load', async ({
  page
}) => {
  await expect(link(page)).not.toHaveAttribute('disabled', '');
});

test('a link is disabled when its media query stops matching', async ({
  page
}) => {
  await expect(link(page)).not.toHaveAttribute('disabled', '');
  await zoomTo(page, 6);
  await expect(link(page)).toHaveAttribute('disabled', '');
});

test('a link re-enables when its media query matches again', async ({
  page
}) => {
  await zoomTo(page, 6);
  await expect(link(page)).toHaveAttribute('disabled', '');
  await zoomTo(page, 3);
  await expect(link(page)).not.toHaveAttribute('disabled', '');
});

test('setting a non-matching media query disables the link', async ({
  page
}) => {
  await expect(link(page)).not.toHaveAttribute('disabled', '');
  await setMedia(page, '(map-zoom: 9)');
  await expect(link(page)).toHaveAttribute('disabled', '');
});

test('removing the media attribute enables the link', async ({ page }) => {
  await setMedia(page, '(map-zoom: 9)');
  await expect(link(page)).toHaveAttribute('disabled', '');
  await page.evaluate(() =>
    document
      .querySelector('map-link[data-testid="tile-link"]')
      .removeAttribute('media')
  );
  await expect(link(page)).not.toHaveAttribute('disabled', '');
});

test('an invalid media query is treated as non-matching', async ({ page }) => {
  await setMedia(page, '(foo ');
  await expect(link(page)).toHaveAttribute('disabled', '');
});
