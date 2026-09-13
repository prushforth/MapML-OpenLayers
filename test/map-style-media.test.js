import { expect, test } from '@playwright/test';

/**
 * `<map-style media>` — a media-gated inline style connects (renders its
 * generated `<style>`) only while its viewer `matchMedia(query)` matches, and
 * re-evaluates on the matcher's `change` event (driven here by zoom changes).
 *
 * Ported from MapML.js test/e2e/elements/map-style/map-style-media.{html,test.js},
 * asserting the native OpenLayers state (whether the `<map-style>` owns a
 * rendered `styleElement`, and the feature's resolved stroke colour) rather
 * than a screenshot.
 *
 * Fixture: test/fixtures/map-style-media.html.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/map-style-media.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() => {
    const layer = document.querySelector('#styled-layer');
    return layer?._mapmlvectors?.getSource().getFeatures().length === 1;
  });
});

// Whether a <map-style> currently owns a rendered generated <style>.
function isRendered(page, testid) {
  return page.evaluate((tid) => {
    const s = document.querySelector(`map-style[data-testid="${tid}"]`);
    return Object.prototype.hasOwnProperty.call(s, 'styleElement');
  }, testid);
}

// Resolved stroke colour (rgb string) of the single classed polygon.
function polyStroke(page) {
  return page.evaluate(() => {
    const layer = document.querySelector('#styled-layer');
    const feat = layer._mapmlvectors.getSource().getFeatures()[0];
    const stroke = feat.getStyle().getStroke();
    return stroke ? stroke.getColor() : null;
  });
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

test('a map-style with a matching media query renders', async ({ page }) => {
  expect(await isRendered(page, 'orange')).toBe(true);
  expect(await polyStroke(page)).toBe('rgb(255, 165, 0)');
});

test('a map-style with a non-matching media query does not render', async ({
  page
}) => {
  expect(await isRendered(page, 'pink')).toBe(false);
});

test('a media-gated style with no query always renders', async ({ page }) => {
  expect(await isRendered(page, 'base')).toBe(true);
});

test('the matching set follows the map zoom', async ({ page }) => {
  await zoomTo(page, 2);
  // orange `(map-zoom: 3)` no longer matches; pink `(map-zoom: 2)` now does.
  // Generous poll timeouts: the restyle rides the map-moveend matchMedia change
  // event, which can lag under full-suite (single-worker) load.
  await expect.poll(() => isRendered(page, 'orange'), { timeout: 10000 }).toBe(
    false
  );
  await expect
    .poll(() => isRendered(page, 'pink'), { timeout: 10000 })
    .toBe(true);
  await expect
    .poll(() => polyStroke(page), { timeout: 10000 })
    .toBe('rgb(255, 192, 203)');
});

test('removing the media attribute connects a non-matching style', async ({
  page
}) => {
  // pink `(map-zoom: 2)` does not match at zoom 3.
  expect(await isRendered(page, 'pink')).toBe(false);
  await page.evaluate(() =>
    document
      .querySelector('map-style[data-testid="pink"]')
      .removeAttribute('media')
  );
  await expect.poll(() => isRendered(page, 'pink')).toBe(true);
  // pink is the last style in light-DOM order, so it now wins the cascade.
  await expect.poll(() => polyStroke(page)).toBe('rgb(255, 192, 203)');
});

test('setting a non-matching media disconnects a matching style', async ({
  page
}) => {
  expect(await isRendered(page, 'orange')).toBe(true);
  await page.evaluate(() => {
    document.querySelector('map-style[data-testid="orange"]').media =
      '(map-zoom: 2)';
  });
  await expect.poll(() => isRendered(page, 'orange')).toBe(false);
  // Falls back to the base (red) style.
  await expect.poll(() => polyStroke(page)).toBe('rgb(255, 0, 0)');
});

test('an invalid media query is treated as non-matching', async ({ page }) => {
  await page.evaluate(() => {
    document.querySelector('map-style[data-testid="orange"]').media =
      'invalid query';
  });
  await expect.poll(() => isRendered(page, 'orange')).toBe(false);
});
