import { expect, test } from '@playwright/test';

/**
 * Projection-mismatch layer disabling. Ported from the disabling assertions in
 * MapML.js `test/e2e/mapml-viewer/customTCRS.test.js` ("Simple Custom TCRS":
 * a layer whose content projection differs from the map's is disabled, a
 * matching layer is not).
 *
 * On a British National Grid (BNG) map: a layer with an OSMTILE `<map-extent>`
 * is disabled (projection mismatch), while a layer of BNG features in view is
 * not. Assertions are against the reflected `disabled` attribute (the same
 * signal MapML.js exposes) plus the layers' `.disabled` property.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/custom-projection-disable.html', {
    waitUntil: 'load'
  });
  const map = page.locator('mapml-viewer');
  await map.evaluate((m) => m.whenReady());
  await map.evaluate((m) => m.whenLayersReady());
  // _validateDisabled is deferred with setTimeout(0); give it (and the initial
  // render) a beat to settle.
  await page.waitForTimeout(200);
});

test('a layer whose CRS matches the map projection is not disabled', async ({
  page
}) => {
  const layer = page.locator('#matched');
  await expect(layer).not.toHaveAttribute('disabled', /.*/);
  const disabledProp = await layer.evaluate((l) => l.disabled);
  expect(disabledProp).toBe(false);
});

test('a layer with a projection-mismatched extent is disabled', async ({
  page
}) => {
  const layer = page.locator('#mismatched');
  await expect(layer).toHaveAttribute('disabled', '');
  const disabledProp = await layer.evaluate((l) => l.disabled);
  expect(disabledProp).toBe(true);
});

test('the mismatched extent itself reports disabled via _projectionMatch', async ({
  page
}) => {
  const result = await page.evaluate(() => {
    const extent = document
      .querySelector('#mismatched')
      .querySelector('map-extent');
    return {
      projectionMatch: extent._projectionMatch(),
      disabled: extent.disabled,
      hasAttr: extent.hasAttribute('disabled')
    };
  });
  expect(result.projectionMatch).toBe(false);
  expect(result.disabled).toBe(true);
  expect(result.hasAttr).toBe(true);
});
