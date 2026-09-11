import { expect, test } from '@playwright/test';

/**
 * Context menu slice — right-click / keyboard-activated menu ported from
 * MapML.js's ContextMenu handler. MVP items: Back / Forward / Reload /
 * Fullscreen, wired to the viewer's history + fullscreen API.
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
const item = (page, id) => menu(page).locator(`button[data-id="${id}"]`);

async function openMenu(page) {
  const canvas = page.locator('mapml-viewer canvas').first();
  await canvas.click({ button: 'right', position: { x: 120, y: 120 } });
  await expect(menu(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/history.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
});

test('right-click opens the menu with the MVP items', async ({ page }) => {
  await openMenu(page);
  await expect(item(page, 'back')).toContainText('Back');
  await expect(item(page, 'forward')).toContainText('Forward');
  await expect(item(page, 'reload')).toContainText('Reload');
  await expect(item(page, 'fullscreen')).toContainText('View fullscreen');
});

test('Back/Reload are disabled at the initial location', async ({ page }) => {
  await openMenu(page);
  await expect(item(page, 'back')).toBeDisabled();
  await expect(item(page, 'reload')).toBeDisabled();
  await expect(item(page, 'forward')).toBeDisabled();
});

test('Back is enabled after a move and returns the map', async ({ page }) => {
  const initial = await page.evaluate(() => {
    const v = document.querySelector('mapml-viewer').map.getView();
    return { center: v.getCenter(), zoom: v.getZoom() };
  });
  await moveTo(page, [1000000, 2000000], 3);
  await openMenu(page);
  await expect(item(page, 'back')).toBeEnabled();
  await Promise.all([
    page.evaluate(
      () =>
        new Promise((r) =>
          document.querySelector('mapml-viewer').map.once('moveend', () => r())
        )
    ),
    item(page, 'back').click()
  ]);
  const after = await page.evaluate(() => {
    const v = document.querySelector('mapml-viewer').map.getView();
    return { center: v.getCenter(), zoom: v.getZoom() };
  });
  expect(after.zoom).toBe(initial.zoom);
  expect(after.center[0]).toBeCloseTo(initial.center[0], 3);
  expect(after.center[1]).toBeCloseTo(initial.center[1], 3);
});

test('activating an item closes the menu', async ({ page }) => {
  await openMenu(page);
  await item(page, 'fullscreen').evaluate((el) => {
    // Stub the request so headless does not need a real fullscreen gesture.
    const viewer = document.querySelector('mapml-viewer');
    viewer.requestFullscreen = () => Promise.resolve();
    el.click();
  });
  await expect(menu(page)).toBeHidden();
});

test('Escape closes an open menu', async ({ page }) => {
  await openMenu(page);
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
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

test('arrow keys navigate the open menu without panning the map', async ({
  page
}) => {
  const before = await page.evaluate(() =>
    document.querySelector('mapml-viewer').map.getView().getCenter()
  );
  // Open via keyboard so focus lands on the first item.
  await page.locator('mapml-viewer').focus();
  await page.keyboard.press('Shift+F10');
  await expect(menu(page)).toBeVisible();

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');

  const after = await page.evaluate(() =>
    document.querySelector('mapml-viewer').map.getView().getCenter()
  );
  expect(after[0]).toBeCloseTo(before[0], 6);
  expect(after[1]).toBeCloseTo(before[1], 6);
});

test('View Source opens the map source and closes the menu', async ({
  page
}) => {
  await page.evaluate(() => {
    window.__opened = [];
    window.open = (url) => {
      window.__opened.push(url);
      return null;
    };
  });
  await openMenu(page);
  await expect(item(page, 'view-source')).toContainText('View Map Source');
  await item(page, 'view-source').click();
  await expect(menu(page)).toBeHidden();
  const opened = await page.evaluate(() => window.__opened);
  expect(opened).toHaveLength(1);
  expect(opened[0]).toMatch(/^blob:/);
});

test('the V shortcut invokes View Source on the open menu', async ({ page }) => {
  await page.evaluate(() => {
    window.__opened = [];
    window.open = (url) => {
      window.__opened.push(url);
      return null;
    };
  });
  await openMenu(page);
  await page.keyboard.press('v');
  await expect(menu(page)).toBeHidden();
  const opened = await page.evaluate(() => window.__opened);
  expect(opened).toHaveLength(1);
});

