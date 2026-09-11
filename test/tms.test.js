import { expect, test } from '@playwright/test';

/**
 * TMS tile addressing — a `<map-link tms rel="tile">` inverts the tile row so
 * row 0 is the SOUTH (bottom) tile, per the Tile Map Service convention.
 *
 * Ported from MapML.js `test/e2e/core/tms.test.js`. MapML.js (Leaflet) asserts
 * the order of the rendered tile `<img>` elements; OpenLayers renders tiles to a
 * canvas, so instead we assert on the URLs the layer's tile source generates.
 * OL's built-in `{-y}` placeholder does the same arithmetic MapML.js does
 * (`globalTileRange.max.y - coords.y`), so a TMS row equals `height - 1 - y`.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/tms.html', { waitUntil: 'load' });
  await page.waitForFunction(() => {
    const links = document.querySelectorAll('map-link[rel=tile]');
    return links.length === 2 && [...links].every((l) => l._layer);
  });
});

test('the tms attribute is reflected', async ({ page }) => {
  const tms = await page.evaluate(() => {
    const [tmsLink, xyzLink] = document.querySelectorAll('map-link[rel=tile]');
    return { tms: tmsLink.tms, xyz: xyzLink.tms };
  });
  expect(tms.tms).toBe(true);
  expect(tms.xyz).toBe(false);
});

test('a tms link inverts the tile row (bottom-origin)', async ({ page }) => {
  const result = await page.evaluate(() => {
    const [tmsLink] = document.querySelectorAll('map-link[rel=tile]');
    const source = tmsLink._layer.getSource();
    const proj = source.getProjection();
    const height = source.getTileGrid().getFullTileRange(1).getHeight();
    const fn = source.getTileUrlFunction();
    return {
      height,
      topRow: fn([1, 1, 0], 1, proj),
      bottomRow: fn([1, 1, 1], 1, proj)
    };
  });
  // OSMTILE zoom 1 is a 2x2 grid, so height 2 -> row = 1 - y.
  expect(result.height).toBe(2);
  expect(result.topRow).toContain('/1/1/1.png');
  expect(result.bottomRow).toContain('/1/1/0.png');
});

test('a non-tms link uses top-origin rows unchanged', async ({ page }) => {
  const result = await page.evaluate(() => {
    const xyzLink = document.querySelectorAll('map-link[rel=tile]')[1];
    const source = xyzLink._layer.getSource();
    const proj = source.getProjection();
    const fn = source.getTileUrlFunction();
    return {
      topRow: fn([1, 1, 0], 1, proj),
      bottomRow: fn([1, 1, 1], 1, proj)
    };
  });
  expect(result.topRow).toContain('/1/1/0.png');
  expect(result.bottomRow).toContain('/1/1/1.png');
});
