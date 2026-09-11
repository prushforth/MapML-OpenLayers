import { expect, test } from '@playwright/test';

/**
 * Toggle Controls context-menu item — flips the viewer's `controls`
 * attribute, installing/uninstalling the optional controls (currently the
 * layer control). Attribution is sacred and always remains. Mirrors
 * MapML.js's `_toggleControls`.
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const layerControl = (page) =>
  page.locator('mapml-viewer').locator('.mapml-layer-control');
const attribution = (page) =>
  page.locator('mapml-viewer').locator('.ol-attribution');
const menu = (page) =>
  page
    .locator('mapml-viewer')
    .locator(
      '.mapml-contextmenu:not(.mapml-submenu):not(.mapml-layer-menu):not(.mapml-extent-menu)'
    );

async function openMenu(page) {
  await page
    .locator('mapml-viewer canvas')
    .first()
    .click({ button: 'right', position: { x: 150, y: 150 } });
  await expect(menu(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/layer-control.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
});

test('Toggle Controls hides then restores the layer control', async ({
  page
}) => {
  await expect(layerControl(page)).toBeAttached();

  await openMenu(page);
  await menu(page).locator('button[data-id="toggle-controls"]').click();
  await expect(layerControl(page)).toHaveCount(0);
  // Attribution is sacred — it stays.
  await expect(attribution(page)).toBeAttached();

  await openMenu(page);
  await menu(page).locator('button[data-id="toggle-controls"]').click();
  await expect(layerControl(page)).toBeAttached();
});

test('the T shortcut toggles controls when the menu is open', async ({
  page
}) => {
  await expect(layerControl(page)).toBeAttached();
  await openMenu(page);
  await page.keyboard.press('t');
  await expect(menu(page)).toBeHidden();
  await expect(layerControl(page)).toHaveCount(0);
});
