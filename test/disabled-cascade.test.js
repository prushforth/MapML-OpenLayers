import { expect, test } from '@playwright/test';

/**
 * Disabled cascade (layer -> extent -> link), ported from MapML.js
 * multipleExtents.test.js ("Layer is disabled in layer control when all
 * extents are out of bounds" / "Extent is individually disabled in layer
 * control when out of bounds") and the queryable-out-of-bounds assertions in
 * map-link.test.js.
 *
 * A single <map-layer> holds two <map-extent>s (east, west) whose rel=query
 * links bound distinct regions. The cascade under test:
 *   map-link.isVisible()  (bounds/zoom overlap)
 *     -> map-extent._validateDisabled()  (all templates invisible => disabled)
 *       -> map-layer._validateDisabled() (all extents disabled => disabled)
 * with the layer-control labels italicized for every disabled element.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/disabled-cascade.html', {
    waitUntil: 'load'
  });
  const map = page.locator('mapml-viewer');
  await map.evaluate((m) => m.whenReady());
  await map.evaluate((m) => m.whenLayersReady());
  await page.waitForTimeout(200);
});

// _validateDisabled is deferred with setTimeout(0); give the cascade a beat to
// settle after a move, then read the reflected disabled state + layer-control
// font-style for the layer and both extents.
async function readCascade(page) {
  await page.waitForTimeout(200);
  return page.evaluate(() => {
    const layer = document.querySelector('map-layer');
    const east = document.querySelector('map-extent[label=east]');
    const west = document.querySelector('map-extent[label=west]');
    const fs = (el) =>
      el._layerControlLabel
        ? getComputedStyle(el._layerControlLabel).fontStyle
        : null;
    return {
      layerDisabled: layer.disabled,
      layerHasAttr: layer.hasAttribute('disabled'),
      layerCheckboxDisabled: layer._layerControlCheckbox.disabled,
      layerFontStyle: fs(layer),
      eastDisabled: east.disabled,
      eastHasAttr: east.hasAttribute('disabled'),
      eastFontStyle: fs(east),
      westDisabled: west.disabled,
      westHasAttr: west.hasAttribute('disabled'),
      westFontStyle: fs(west),
      eastLinkVisible: east.querySelector('map-link').isVisible(),
      westLinkVisible: west.querySelector('map-link').isVisible()
    };
  });
}

function moveTo(page, lat, lon, zoom) {
  return page
    .locator('mapml-viewer')
    .evaluate((m, z) => m.zoomTo(z.lat, z.lon, z.zoom), { lat, lon, zoom });
}

test('both extents in view: nothing disabled', async ({ page }) => {
  await moveTo(page, 45, -100, 1);
  const s = await readCascade(page);
  expect(s.eastLinkVisible).toBe(true);
  expect(s.westLinkVisible).toBe(true);
  expect(s.eastDisabled).toBe(false);
  expect(s.westDisabled).toBe(false);
  expect(s.layerDisabled).toBe(false);
  expect(s.layerHasAttr).toBe(false);
  expect(s.layerCheckboxDisabled).toBe(false);
  expect(s.layerFontStyle).toBe('normal');
  expect(s.eastFontStyle).toBe('normal');
  expect(s.westFontStyle).toBe('normal');
});

test('one extent out of bounds: only that extent is disabled and italicized', async ({
  page
}) => {
  // Zoom in over the east region -> the west extent no longer overlaps the view.
  await moveTo(page, 45, -80, 4);
  const s = await readCascade(page);

  // west link out of bounds -> west extent disabled + italic
  expect(s.westLinkVisible).toBe(false);
  expect(s.westDisabled).toBe(true);
  expect(s.westHasAttr).toBe(true);
  expect(s.westFontStyle).toBe('italic');

  // east link still visible -> east extent enabled, not italic
  expect(s.eastLinkVisible).toBe(true);
  expect(s.eastDisabled).toBe(false);
  expect(s.eastHasAttr).toBe(false);
  expect(s.eastFontStyle).toBe('normal');

  // one extent still enabled -> the layer stays enabled (not disabled/italic)
  expect(s.layerDisabled).toBe(false);
  expect(s.layerHasAttr).toBe(false);
  expect(s.layerCheckboxDisabled).toBe(false);
  expect(s.layerFontStyle).toBe('normal');
});

test('the other extent out of bounds disables it symmetrically', async ({
  page
}) => {
  // Zoom in over the west region -> the east extent falls out of view.
  await moveTo(page, 45, -120, 4);
  const s = await readCascade(page);
  expect(s.eastLinkVisible).toBe(false);
  expect(s.eastDisabled).toBe(true);
  expect(s.westLinkVisible).toBe(true);
  expect(s.westDisabled).toBe(false);
  expect(s.layerDisabled).toBe(false);
});

test('all extents out of bounds: the whole layer is disabled and italicized', async ({
  page
}) => {
  // Move to a region neither extent covers (over Europe).
  await moveTo(page, 45, 20, 4);
  const s = await readCascade(page);

  expect(s.eastLinkVisible).toBe(false);
  expect(s.westLinkVisible).toBe(false);
  expect(s.eastDisabled).toBe(true);
  expect(s.westDisabled).toBe(true);
  expect(s.eastFontStyle).toBe('italic');
  expect(s.westFontStyle).toBe('italic');

  // every extent disabled -> the layer itself is disabled
  expect(s.layerDisabled).toBe(true);
  expect(s.layerHasAttr).toBe(true);
  expect(s.layerCheckboxDisabled).toBe(true);
  expect(s.layerFontStyle).toBe('italic');
});

test('panning back into bounds re-enables the whole cascade', async ({
  page
}) => {
  await moveTo(page, 45, 20, 4);
  let s = await readCascade(page);
  expect(s.layerDisabled).toBe(true);

  await moveTo(page, 45, -100, 1);
  s = await readCascade(page);
  expect(s.layerDisabled).toBe(false);
  expect(s.eastDisabled).toBe(false);
  expect(s.westDisabled).toBe(false);
  expect(s.layerFontStyle).toBe('normal');
  expect(s.eastFontStyle).toBe('normal');
  expect(s.westFontStyle).toBe('normal');
});

test('an out-of-zoom-range view disables the extent even when in bounds', async ({
  page
}) => {
  // Constrain the layer's zoom range, then zoom past it while staying centered
  // over both extents; the links go out of zoom range -> extents disabled.
  await page.evaluate(() => {
    const meta = document.querySelector('map-meta[name=zoom]');
    meta.setAttribute('content', 'min=0,max=2');
  });
  await moveTo(page, 45, -100, 6);
  const s = await readCascade(page);
  expect(s.eastLinkVisible).toBe(false);
  expect(s.westLinkVisible).toBe(false);
  expect(s.layerDisabled).toBe(true);
});

test('an author-set disabled attribute is reset by validation on move', async ({
  page
}) => {
  // Ported from MapML.js layerAttributes.test.js "Setting disabled, attribute
  // reset on update/move": `disabled` is a read-only reflected attribute driven
  // by _validateDisabled, so an author write is cleared on the next move while
  // the layer is genuinely in bounds/zoom.
  await moveTo(page, 45, -100, 1);
  await page.evaluate(() =>
    document.querySelector('map-layer').setAttribute('disabled', '')
  );
  // nudge the map so _validateDisabled runs again
  await moveTo(page, 45, -100, 2);
  const s = await readCascade(page);
  expect(s.layerHasAttr).toBe(false);
  expect(s.layerDisabled).toBe(false);
});
