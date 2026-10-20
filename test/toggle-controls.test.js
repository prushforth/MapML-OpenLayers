import { expect, test } from '@playwright/test';

/**
 * Toggle Controls context-menu item — flips the viewer's `controls`
 * attribute, which hides/shows the optional controls (currently the layer
 * control). Attribution is sacred and always remains visible. Mirrors
 * MapML.js's `_toggleControls`, where the attribute only ever decides
 * `hidden`; the controls themselves are created once and stay in the DOM.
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
  await expect(layerControl(page)).toBeVisible();

  await openMenu(page);
  await menu(page).locator('button[data-id="toggle-controls"]').click();
  await expect(layerControl(page)).toBeHidden();
  // Attribution is sacred — it stays.
  await expect(attribution(page)).toBeVisible();

  // The menu item is now disabled (MapML.js disables it while controls are
  // off), so restoring goes through the T shortcut, which bypasses the button.
  await openMenu(page);
  await expect(
    menu(page).locator('button[data-id="toggle-controls"]')
  ).toBeDisabled();
  await page.keyboard.press('t');
  await expect(layerControl(page)).toBeVisible();
});

test('the T shortcut toggles controls when the menu is open', async ({
  page
}) => {
  await expect(layerControl(page)).toBeVisible();
  await openMenu(page);
  await page.keyboard.press('t');
  await expect(menu(page)).toBeHidden();
  await expect(layerControl(page)).toBeHidden();
});
