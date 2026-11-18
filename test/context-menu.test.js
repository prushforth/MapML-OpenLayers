import { expect, test } from '@playwright/test';

/**
 * Context menu keyboard shortcuts, ported from MapML.js's ContextMenu
 * handler. The menu's items and actions are tested in mapml-test
 * test/e2e/core/mapContextMenu.test.js.
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

// Change the view and resolve once OpenLayers finishes the move.
async function moveTo(page, center, zoom) {
  await page.evaluate(
    ({ center, zoom }) =>
      new Promise((resolve) => {
        const map = document.querySelector('mapml-viewer').map;
        map.once('moveend', () => resolve());
        const view = map.getView();
        view.setCenter(center);
        view.setZoom(zoom);
      }),
    { center, zoom }
  );
}

const menu = (page) =>
  page
    .locator('mapml-viewer')
    .locator(
      '.mapml-contextmenu:not(.mapml-submenu):not(.mapml-layer-menu):not(.mapml-extent-menu)'
    );

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/history.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
});

test('Alt+ArrowLeft navigates back without opening the menu', async ({
  page
}) => {
  const initial = await page.evaluate(() => {
    const v = document.querySelector('mapml-viewer').map.getView();
    return { center: v.getCenter(), zoom: v.getZoom() };
  });
  await moveTo(page, [1000000, 2000000], 3);
  await page.locator('mapml-viewer').focus();
  await Promise.all([
    page.evaluate(
      () =>
        new Promise((r) =>
          document.querySelector('mapml-viewer').map.once('moveend', () => r())
        )
    ),
    page.keyboard.press('Alt+ArrowLeft')
  ]);
  const after = await page.evaluate(() => {
    const v = document.querySelector('mapml-viewer').map.getView();
    return { center: v.getCenter(), zoom: v.getZoom() };
  });
  expect(after.zoom).toBe(initial.zoom);
  expect(after.center[0]).toBeCloseTo(initial.center[0], 3);
  await expect(menu(page)).toBeHidden();
});
