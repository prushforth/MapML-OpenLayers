import { expect, test } from '@playwright/test';

/**
 * `<map-meta>` slice. Verifies the ported `<map-meta>` element plus the
 * `Util.getBoundsFromMeta` / `getZoomBoundsFromMeta` / `_convertAndFormatPCRS`
 * chain that MapML.js uses to derive `<map-layer>.extent`.
 *
 * The GCRS extent meta is round-tripped (declared lon/lat -> PCRS -> back to
 * GCRS), so the assertions are self-checking without hard-coded projected
 * magic numbers: the derived `extent.topLeft.gcrs` must come back to the
 * declared corners.
 */

// 1×1 transparent PNG so any tile request never hits the network.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/meta-extent.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('#meta-layer')?.extent)
  );
});

test('map-meta custom element is defined', async ({ page }) => {
  const defined = await page.evaluate(() =>
    Boolean(customElements.get('map-meta'))
  );
  expect(defined).toBe(true);
});

test('map-meta name/content reflect and validate', async ({ page }) => {
  const result = await page.evaluate(() => {
    const meta = document.querySelector('#meta-layer > map-meta[name=zoom]');
    const before = meta.content;
    // cs validation: a bad cs content is rejected by the setter.
    const cs = document.createElement('map-meta');
    cs.name = 'cs';
    cs.content = 'bogus';
    const rejected = cs.content;
    cs.content = 'gcrs';
    const accepted = cs.content;
    // name validation: only the known names are accepted.
    const bad = document.createElement('map-meta');
    bad.name = 'not-a-name';
    return { before, name: meta.name, rejected, accepted, badName: bad.name };
  });
  expect(result.name).toBe('zoom');
  expect(result.before).toBe('min=2,max=6');
  expect(result.rejected).toBeNull();
  expect(result.accepted).toBe('gcrs');
  expect(result.badName).toBeNull();
});

test('layer.extent derives from map-meta extent + zoom', async ({ page }) => {
  const extent = await page.$eval('#meta-layer', (layer) => layer.extent);

  // Envelope shape matches MapML.js's _convertAndFormatPCRS + {zoom}.
  expect(extent).toHaveProperty('topLeft');
  expect(extent).toHaveProperty('bottomRight');
  expect(extent).toHaveProperty('zoom');
  expect(extent.projection).toBe('OSMTILE');
  expect(Array.isArray(extent.topLeft.tcrs)).toBe(true);
  expect(Array.isArray(extent.topLeft.tilematrix)).toBe(true);

  // GCRS round-trip: declared corners come back through project -> unproject.
  expect(extent.topLeft.gcrs.horizontal).toBeCloseTo(-100, 3);
  expect(extent.topLeft.gcrs.vertical).toBeCloseTo(60, 3);
  expect(extent.bottomRight.gcrs.horizontal).toBeCloseTo(40, 3);
  expect(extent.bottomRight.gcrs.vertical).toBeCloseTo(-20, 3);

  // PCRS eastings/northings are ordered NW (topLeft) / SE (bottomRight).
  expect(extent.topLeft.pcrs.horizontal).toBeLessThan(
    extent.bottomRight.pcrs.horizontal
  );
  expect(extent.topLeft.pcrs.vertical).toBeGreaterThan(
    extent.bottomRight.pcrs.vertical
  );

  // Zoom range comes from <map-meta name="zoom" content="min=2,max=6">.
  expect(extent.zoom.minZoom).toBe(2);
  expect(extent.zoom.maxZoom).toBe(6);
});

test('layer without meta falls back to the whole projection extent', async ({
  page
}) => {
  const extent = await page.$eval('#nometa-layer', (layer) => layer.extent);
  expect(extent).toHaveProperty('topLeft');
  expect(extent).toHaveProperty('bottomRight');
  // Whole projection: near-global GCRS coverage and full zoom range.
  expect(extent.topLeft.gcrs.horizontal).toBeCloseTo(-180, 0);
  expect(extent.bottomRight.gcrs.horizontal).toBeCloseTo(180, 0);
  expect(extent.zoom.minZoom).toBe(0);
  expect(extent.zoom.maxZoom).toBeGreaterThan(6);
});
