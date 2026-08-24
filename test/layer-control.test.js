import { expect, test } from '@playwright/test';

/**
 * Layer-control slice. Verifies the genuine ol/control/Control renders the
 * MapML.js-style panel: a collapsed toggle, a per-layer fieldset for each
 * <map-layer>, checkbox-driven visibility, a settings panel, and nested
 * <map-extent> sublayer fieldsets.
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
  await page.goto('/test/fixtures/layer-control.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(
      document
        .querySelector('mapml-viewer')
        ?.shadowRoot?.querySelector('.mapml-layer-control')
    )
  );
});

test('renders a collapsed toggle and one fieldset per layer', async ({
  page
}) => {
  await expect(page.locator('.leaflet-control-layers-toggle')).toBeVisible();
  await expect(page.locator('.mapml-layer-control')).not.toHaveAttribute(
    'hidden',
    ''
  );
  await expect(page.locator('fieldset.mapml-layer-item')).toHaveCount(2);
  await expect(
    page.locator('fieldset.mapml-layer-item .mapml-layer-item-name').first()
  ).toHaveText('Base');
});

test('expands on hover', async ({ page }) => {
  await page.locator('.mapml-layer-control').hover();
  await expect(page.locator('.mapml-layer-control')).toHaveClass(
    /leaflet-control-layers-expanded/
  );
});

test('unchecking a layer hides its group', async ({ page }) => {
  await page.locator('.mapml-layer-control').hover();
  const checkbox = page
    .locator('fieldset.mapml-layer-item')
    .first()
    .locator(
      '> .mapml-layer-item-properties input.leaflet-control-layers-selector'
    );
  await checkbox.uncheck();
  const visible = await page.evaluate(() => {
    const layer = document.querySelector('mapml-viewer > map-layer');
    return layer._layerGroup.getVisible();
  });
  expect(visible).toBe(false);
  await expect(
    page.locator('mapml-viewer > map-layer').first()
  ).not.toHaveAttribute('checked', '');
});

test('settings panel reveals the nested extent sublayer', async ({ page }) => {
  await page.locator('.mapml-layer-control').hover();
  const firstItem = page.locator('fieldset.mapml-layer-item').first();
  await firstItem
    .locator(
      '> .mapml-layer-item-properties .mapml-layer-item-settings-control'
    )
    .click();
  await expect(
    firstItem.locator('fieldset.mapml-layer-grouped-extents')
  ).not.toHaveAttribute('hidden', '');
  await expect(firstItem.locator('fieldset.mapml-layer-extent')).toHaveCount(1);
});

test('the attribution control follows the layer control in the tab order', async ({
  page
}) => {
  const order = await page.evaluate(() => {
    const parent = document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.ol-overlaycontainer-stopevent');
    return Array.from(parent.children).map((c) => c.className.split(' ')[0]);
  });
  const layerIndex = order.indexOf('mapml-layer-control');
  const attrIndex = order.indexOf('ol-attribution');
  expect(layerIndex).toBeGreaterThanOrEqual(0);
  expect(attrIndex).toBeGreaterThan(layerIndex);
  // The disclosure button stays keyboard-reachable.
  const tabIndex = await page.evaluate(
    () =>
      document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.ol-attribution button').tabIndex
  );
  expect(tabIndex).toBe(0);
});
