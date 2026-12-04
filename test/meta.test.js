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

test('map-input zoom min/max fall back to an ancestor map-meta zoom', async ({
  page
}) => {
  // #input-layer's zoom input declares no min/max; the parent layer carries
  // <map-meta name="zoom" content="min=3,max=7">, so input.min/max resolve to
  // the layer's derived extent zoom range.
  const result = await page.$eval('#input-layer map-input[type=zoom]', (z) => ({
    min: z.min,
    max: z.max
  }));
  expect(result.min).toBe('3');
  expect(result.max).toBe('7');
});

test('map-extent derives bounds from location inputs and zoom from meta', async ({
  page
}) => {
  const ext = await page.$eval('#input-layer map-extent', (extent) => {
    extent._calculateBounds();
    const layer = extent._extentGroup;
    return {
      minX: layer.bounds.min.x,
      maxX: layer.bounds.max.x,
      minY: layer.bounds.min.y,
      maxY: layer.bounds.max.y,
      zoom: layer.zoomBounds
    };
  });
  // Location inputs (min/max present) drive a finite, ordered PCRS envelope.
  expect(Number.isFinite(ext.minX)).toBe(true);
  expect(ext.maxX).toBeGreaterThan(ext.minX);
  expect(ext.maxY).toBeGreaterThan(ext.minY);
  // Zoom range comes from the ancestor <map-meta name="zoom"> (min=3,max=7).
  expect(ext.zoom.minZoom).toBe(3);
  expect(ext.zoom.maxZoom).toBe(7);
});

test('layer.extent zoom reflects child extent + layer meta union', async ({
  page
}) => {
  const extent = await page.$eval('#input-layer', (layer) => layer.extent);
  expect(extent.zoom.minZoom).toBe(3);
  expect(extent.zoom.maxZoom).toBe(7);
});

test('tile layer applies derived display-zoom range (OL exclusive min)', async ({
  page
}) => {
  // #input-layer's tile link resolves zoom min=3,max=7 (from the layer's
  // <map-meta name="zoom">); OL layer minZoom is exclusive, so it is min-1.
  const zoom = await page.$eval('#input-layer map-link[rel=tile]', (link) => ({
    min: link._layer.getMinZoom(),
    max: link._layer.getMaxZoom()
  }));
  expect(zoom.min).toBe(2);
  expect(zoom.max).toBe(7);
});

test('tile layer requests only the tiles its map-input bounds span, unclipped', async ({
  page
}) => {
  // As MapML.js's getTileUrl: the bounds pick the tiles, which are drawn
  // whole, so the layer has no `extent` (OL would clip the drawing to it).
  const info = await page.$eval('#input-layer map-link[rel=tile]', (link) => {
    const { min, max } = link.getBounds();
    const source = link._layer.getSource();
    const grid = source.getTileGrid();
    const url = source.getTileUrlFunction();
    const z = 5;
    const inside = grid.getTileCoordForCoordAndZ(
      [(min.x + max.x) / 2, (min.y + max.y) / 2],
      z
    );
    const outside = [z, 0, 0];
    const [x0, y0, x1, y1] = grid.getTileCoordExtent(outside);
    return {
      bounds: [min.x, min.y, max.x, max.y],
      layerExtent: link._layer.getExtent(),
      outsideMissesBounds: x1 < min.x || x0 > max.x || y1 < min.y || y0 > max.y,
      insideUrl: url(inside, 1, source.getProjection()),
      outsideUrl: url(outside, 1, source.getProjection())
    };
  });
  expect(info.bounds.every((n) => Number.isFinite(n))).toBe(true);
  expect(info.bounds[2]).toBeGreaterThan(info.bounds[0]);
  expect(info.bounds[3]).toBeGreaterThan(info.bounds[1]);
  expect(info.layerExtent).toBeUndefined();
  expect(info.outsideMissesBounds).toBe(true);
  expect(info.insideUrl).toMatch(/\/tiles\/5\/\d+\/\d+\.png$/);
  expect(info.outsideUrl).toBeUndefined();
});

test('a whole-projection global tile layer leaves its extent unset so it wraps', async ({
  page
}) => {
  // #nometa-layer's zoom input is min=0,max=10 with no location bounds, so the
  // extent falls back to the whole projection. On a wrapping (global) OSMTILE
  // projection a full-world layer must NOT clip to one world (the OL layer
  // `extent` is a hard, non-wrapping rectangle), so `extent` is left unset and
  // the earth repeats like Leaflet; the tile grid still bounds tile requests.
  const info = await page.$eval('#nometa-layer map-link[rel=tile]', (link) => ({
    min: link._layer.getMinZoom(),
    max: link._layer.getMaxZoom(),
    extent: link._layer.getExtent()
  }));
  expect(info.min).toBe(-1);
  expect(info.max).toBe(10);
  expect(info.extent).toBeUndefined();
});
