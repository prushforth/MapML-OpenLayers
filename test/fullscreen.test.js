import { expect, test } from '@playwright/test';

/**
 * Fullscreen slice — the viewer exposes toggleFullScreen(), driving the
 * standard Fullscreen API on the host element (OpenLayers ships no
 * `map.toggleFullscreen()` equivalent to MapML.js's Leaflet plugin). The
 * context menu's Fullscreen item and the `F` shortcut both call it.
 *
 * The in-shadow-root cases are ported from MapML.js
 * `test/e2e/elements/mapml-viewer/mapml-viewer-in-shadow-root.test.js`, whose
 * `M.Util.getClosest(map.getContainer(), ':fullscreen')` assertion is upstream's
 * way of asking "which viewer is fullscreen" — `document.fullscreenElement` is
 * retargeted to the outermost shadow host and so can never be the viewer.
 * `viewer.isFullScreen()` is this port's equivalent.
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const FULLSCREEN_TITLE = /(View)|(Exit) Fullscreen/i;

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
});

test.describe('toggleFullScreen() API', () => {
  test.beforeEach(async ({ page }) => {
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

  test('toggleFullScreen() exits fullscreen when the viewer is fullscreen', async ({
    page
  }) => {
    const exited = await page.evaluate(() => {
      const viewer = document.querySelector('mapml-viewer');
      // Pretend the viewer carries the :fullscreen flag.
      viewer.isFullScreen = () => true;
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
});

test.describe('mapml-viewer in a shadow root', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/test/fixtures/viewer-in-shadow-root.html', {
      waitUntil: 'load'
    });
    await page.waitForFunction(
      () =>
        Boolean(
          document.querySelector('host-element').shadowRoot.querySelector(
            '#map1'
          )?.map
        ) && Boolean(document.querySelector('#map3')?.map)
    );
  });

  test('the fullscreen button enters and exits fullscreen on a viewer in a shadow root', async ({
    page
  }) => {
    const map1 = page.getByTestId('map1');
    const fullscreenButton = map1.getByTitle(FULLSCREEN_TITLE);

    await fullscreenButton.click();
    // document.fullscreenElement is retargeted to the shadow host, not the viewer.
    await page.waitForFunction(() => Boolean(document.fullscreenElement));
    expect(await page.evaluate(() => document.fullscreenElement.tagName)).toBe(
      'HOST-ELEMENT'
    );
    expect(await map1.evaluate((m) => m.isFullScreen())).toBe(true);
    await expect(fullscreenButton).toHaveAttribute('title', /Exit/i);

    // The regression: the exit branch has to recognize its own fullscreen state.
    await fullscreenButton.click();
    await page.waitForFunction(() => !document.fullscreenElement);
    expect(await map1.evaluate((m) => m.isFullScreen())).toBe(false);
    await expect(fullscreenButton).toHaveAttribute('title', /View/i);
  });

  test('the context menu Fullscreen item enters and exits fullscreen in a shadow root', async ({
    page
  }) => {
    const map2 = page.getByTestId('map2');
    await map2.click();
    await page.keyboard.press('Shift+F10');
    await page.keyboard.press('F');
    await page.waitForFunction(() => Boolean(document.fullscreenElement));
    expect(await map2.evaluate((m) => m.isFullScreen())).toBe(true);

    await page.keyboard.press('Shift+F10');
    await page.keyboard.press('F');
    await page.waitForFunction(() => !document.fullscreenElement);
    expect(await map2.evaluate((m) => m.isFullScreen())).toBe(false);
  });

  test('the fullscreen button enters and exits fullscreen on a light DOM viewer', async ({
    page
  }) => {
    const map3 = page.getByTestId('map3');
    const fullscreenButton = map3.getByTitle(FULLSCREEN_TITLE);

    await fullscreenButton.click();
    await page.waitForFunction(() => Boolean(document.fullscreenElement));
    expect(await page.evaluate(() => document.fullscreenElement.id)).toBe(
      'map3'
    );
    expect(await map3.evaluate((m) => m.isFullScreen())).toBe(true);

    await fullscreenButton.click();
    await page.waitForFunction(() => !document.fullscreenElement);
    expect(await map3.evaluate((m) => m.isFullScreen())).toBe(false);
  });
});
