import { expect, test } from '@playwright/test';

/**
 * Debug overlay + context-menu "Toggle Debug Mode" — ported from MapML.js's
 * test/e2e/core/debugMode.test.js. MapML.js renders the tile grid + bounds as
 * Leaflet SVG/DOM; OpenLayers renders to a canvas, so the grid/bounds are
 * asserted against native OpenLayers state (the `ol/source/Vector` features,
 * tagged with `debugClass`) instead of CSS selectors, per this repo's canvas
 * re-architecture. The coordinate panel is still real HTML, so its DOM is
 * asserted 1:1.
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const panel = (page) =>
  page.locator('mapml-viewer table.mapml-debug tbody.mapml-debug-panel');
const banner = (page) =>
  page.locator('mapml-viewer table.mapml-debug caption.mapml-debug-banner');

const menu = (page) =>
  page
    .locator('mapml-viewer')
    .locator(
      '.mapml-contextmenu:not(.mapml-submenu):not(.mapml-layer-menu):not(.mapml-extent-menu)'
    );

async function toggleDebug(page) {
  await page.evaluate(() => document.querySelector('mapml-viewer').toggleDebug());
}

// The debugClass tags on the bounds-vector source features.
async function debugClasses(page) {
  return page.evaluate(() =>
    document
      .querySelector('mapml-viewer')
      ._debug._vectors.getSource()
      .getFeatures()
      .map((f) => f.get('debugClass'))
  );
}

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/debug-mode.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
});

test('toggleDebug adds the panel, banner and tile grid', async ({ page }) => {
  await toggleDebug(page);
  await expect(panel(page)).toBeAttached();
  await expect(panel(page).locator('tr.mapml-debug-coordinates')).toHaveCount(6);
  await expect(banner(page)).toHaveText('Debug mode');

  const grid = await page.evaluate(() => {
    const v = document.querySelector('mapml-viewer');
    return v.map.getLayers().getArray().includes(v._debug._grid);
  });
  expect(grid).toBe(true);
});

test('bounds vectors: projection centre, per-layer bounds and total', async ({
  page
}) => {
  await toggleDebug(page);
  const classes = await debugClasses(page);
  expect(classes).toContain('projection-centre');
  expect(classes).toContain('cbmt-inline-layer');
  expect(classes).toContain('cbmt-large-layer');
  expect(classes).toContain('cbmt-beyond-layer');
  expect(classes).toContain('mapml-total-bounds');
});

test('deselecting a layer drops its bounds rectangle', async ({ page }) => {
  await toggleDebug(page);
  await expect(await debugClasses(page)).toContain('cbmt-inline-layer');

  await page.evaluate(() => {
    document.querySelector('[data-testid="cbmt-inline-layer"]').checked = false;
  });
  await expect
    .poll(async () => (await debugClasses(page)).includes('cbmt-inline-layer'))
    .toBe(false);

  await page.evaluate(() => {
    document.querySelector('[data-testid="cbmt-inline-layer"]').checked = true;
  });
  await expect
    .poll(async () => (await debugClasses(page)).includes('cbmt-inline-layer'))
    .toBe(true);
});

test('the coordinate panel populates on pointer move', async ({ page }) => {
  await toggleDebug(page);
  await page.locator('mapml-viewer canvas').first().hover();
  const gcrs = panel(page).locator('tr.mapml-debug-coordinates').nth(5);
  await expect(gcrs).toContainText('gcrs:');
  await expect(gcrs).toContainText('lon:');
  await expect(gcrs).toContainText('lat:');
});

test('toggleDebug a second time removes the overlay', async ({ page }) => {
  await toggleDebug(page);
  await expect(panel(page)).toBeAttached();
  await toggleDebug(page);
  await expect(panel(page)).toHaveCount(0);
  const debug = await page.evaluate(
    () => document.querySelector('mapml-viewer')._debug
  );
  expect(debug ?? null).toBeNull();
});

test('the context menu has a Toggle Debug Mode item that toggles debug', async ({
  page
}) => {
  await page
    .locator('mapml-viewer canvas')
    .first()
    .click({ button: 'right', position: { x: 120, y: 120 } });
  await expect(menu(page)).toBeVisible();
  const debugItem = menu(page).locator('button[data-id="toggle-debug"]');
  await expect(debugItem).toContainText('Toggle Debug Mode');

  await debugItem.click();
  await expect(panel(page)).toBeAttached();
});
