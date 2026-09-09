import { expect, test } from '@playwright/test';

/**
 * Map navigation history slice — the viewer exposes back()/forward()/reload()
 * backed by the MapHistory handler, which snapshots the OpenLayers view on
 * every user `moveend` and replays it on demand. This is the foundation the
 * context menu's Back / Forward / Reload items build on.
 */

// 1×1 transparent PNG so tile requests never hit the network.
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

// Invoke a viewer navigation method and resolve once the replay settles.
async function navigate(page, method) {
  await page.evaluate(
    (method) =>
      new Promise((resolve) => {
        const viewer = document.querySelector('mapml-viewer');
        viewer.map.once('moveend', () => resolve());
        viewer[method]();
      }),
    method
  );
}

function readView(page) {
  return page.evaluate(() => {
    const view = document.querySelector('mapml-viewer').map.getView();
    return { center: view.getCenter(), zoom: view.getZoom() };
  });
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

test('back() returns the map to its previous location', async ({ page }) => {
  const initial = await readView(page);
  await moveTo(page, [1000000, 2000000], 3);
  await navigate(page, 'back');
  const after = await readView(page);
  expect(after.zoom).toBe(initial.zoom);
  expect(after.center[0]).toBeCloseTo(initial.center[0], 3);
  expect(after.center[1]).toBeCloseTo(initial.center[1], 3);
});

test('forward() re-applies a location undone by back()', async ({ page }) => {
  await moveTo(page, [1000000, 2000000], 3);
  await navigate(page, 'back');
  await navigate(page, 'forward');
  const after = await readView(page);
  expect(after.zoom).toBe(3);
  expect(after.center[0]).toBeCloseTo(1000000, 3);
  expect(after.center[1]).toBeCloseTo(2000000, 3);
});

test('reload() collapses history back to the initial location', async ({
  page
}) => {
  const initial = await readView(page);
  await moveTo(page, [1000000, 2000000], 3);
  await moveTo(page, [3000000, 4000000], 4);
  await navigate(page, 'reload');
  const after = await readView(page);
  expect(after.zoom).toBe(initial.zoom);
  expect(after.center[0]).toBeCloseTo(initial.center[0], 3);
  expect(after.center[1]).toBeCloseTo(initial.center[1], 3);
});

test('the reload button enables after the first map movement', async ({
  page
}) => {
  // Regression: MapHistory must be created/enabled before controls are
  // installed so its `moveend` listener runs before the ReloadButton's.
  // Otherwise the button read stale history state and only enabled on the
  // SECOND move (the context menu was unaffected — it reads state lazily).
  const reload = page.locator('mapml-viewer .mapml-reload-button button');
  await expect(reload).toHaveAttribute('aria-disabled', 'true');
  await moveTo(page, [1000000, 2000000], 3);
  await expect(reload).toHaveAttribute('aria-disabled', 'false');
});
