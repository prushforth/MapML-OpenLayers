import { expect, test } from '@playwright/test';

/**
 * Layer-control context menu — ported from MapML.js's
 * test/e2e/core/layerContextMenu.test.js (+ layerContextMenuKeyboard.test.js).
 * Right-clicking a layer or extent row in the layer control opens a two-item
 * menu (Zoom To / Copy). Copy writes the element's resolved markup to the
 * clipboard; Zoom fits the view to the element's bounds.
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const layerMenu = (page) =>
  page.locator('.mapml-contextmenu.mapml-layer-menu');
const extentMenu = (page) =>
  page.locator('.mapml-contextmenu.mapml-extent-menu');

const layerRow = (page, label) =>
  page.locator('.mapml-layer-item-name', { hasText: label });

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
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
  await page.locator('.mapml-layer-control').hover();
});

test('right-clicking a layer row opens the layer menu', async ({ page }) => {
  await layerRow(page, 'Base').click({ button: 'right' });
  await expect(layerMenu(page)).toBeVisible();
  await expect(
    layerMenu(page).locator('button[data-id="zoom-to-layer"]')
  ).toContainText('Zoom To Layer');
  await expect(
    layerMenu(page).locator('button[data-id="copy-layer"]')
  ).toContainText('Copy Layer');
});

test('Escape closes the layer menu', async ({ page }) => {
  await layerRow(page, 'Base').click({ button: 'right' });
  await expect(layerMenu(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(layerMenu(page)).toBeHidden();
});

test('ArrowDown moves focus from Zoom to Copy', async ({ page }) => {
  await layerRow(page, 'Base').click({ button: 'right' });
  await expect(layerMenu(page)).toBeVisible();
  await page.keyboard.press('ArrowDown');
  const focusedId = await page.evaluate(
    () =>
      document.querySelector('mapml-viewer').shadowRoot.activeElement?.dataset
        .id
  );
  expect(focusedId).toBe('copy-layer');
});

test('Copy Layer (L) writes the layer markup to the clipboard', async ({
  page
}) => {
  await layerRow(page, 'Base').click({ button: 'right' });
  await expect(layerMenu(page)).toBeVisible();
  await page.keyboard.press('l');
  await expect(layerMenu(page)).toBeHidden();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('<map-layer');
  expect(copied).toContain('label="Base"');
  expect(copied).toContain('rel="tile"');
  // tref resolved to an absolute URL by getOuterHTML.
  expect(copied).toContain('tref="http');
});

test('Zoom To Layer (Z) fits the view to the layer', async ({ page }) => {
  // Zoom in first so fitting the world-wide Base layer visibly zooms out.
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const map = document.querySelector('mapml-viewer').map;
        map.once('moveend', () => resolve());
        map.getView().setZoom(6);
      })
  );
  // The control collapses on movestart; move the pointer away and hover again
  // so a fresh mouseenter re-expands it.
  await page.mouse.move(10, 10);
  await page.locator('.mapml-layer-control').hover();
  await layerRow(page, 'Base').click({ button: 'right' });
  await expect(layerMenu(page)).toBeVisible();
  await page.keyboard.press('z');
  await expect(layerMenu(page)).toBeHidden();
  await page.waitForFunction(
    () => document.querySelector('mapml-viewer').map.getView().getZoom() < 6
  );
});

test('right-clicking an extent row opens the extent menu', async ({ page }) => {
  // Reveal the nested extent sublayer by expanding the layer settings.
  await page
    .locator('fieldset.mapml-layer-item')
    .first()
    .locator('> .mapml-layer-item-properties .mapml-layer-item-settings-control')
    .click();
  const extentFieldset = page.locator('fieldset.mapml-layer-extent').first();
  await extentFieldset.click({ button: 'right' });
  await expect(extentMenu(page)).toBeVisible();
  // The extent is labelled "Sub-layer" in this locale.
  await expect(
    extentMenu(page).locator('button[data-id="zoom-to-extent"]')
  ).toContainText('Zoom To');
  await expect(
    extentMenu(page).locator('button[data-id="copy-extent"]')
  ).toContainText('Copy');
});
