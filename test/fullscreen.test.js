import { expect, test } from '@playwright/test';

/**
 * Fullscreen slice — the viewer exposes toggleFullScreen(), driving the
 * standard Fullscreen API on the host element (OpenLayers ships no
 * `map.toggleFullscreen()` equivalent to MapML.js's Leaflet plugin). The
 * context menu's Fullscreen item and the `F` shortcut both call it. Real
 * fullscreen needs a trusted user gesture that headless Chromium restricts,
 * so we assert the request/exit branches via the standard API surface.
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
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

test('toggleFullScreen() requests fullscreen on the host when not fullscreen', async ({
  page
}) => {
  const requested = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    let called = false;
    viewer.requestFullscreen = () => {
      called = true;
      return Promise.resolve();
    };
    viewer.toggleFullScreen();
    return called;
  });
  expect(requested).toBe(true);
});

test('toggleFullScreen() exits fullscreen when the host is fullscreen', async ({
  page
}) => {
  const exited = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    // Pretend the host is the current fullscreen element.
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => viewer
    });
    let called = false;
    document.exitFullscreen = () => {
      called = true;
      return Promise.resolve();
    };
    viewer.toggleFullScreen();
    return called;
  });
  expect(exited).toBe(true);
});
