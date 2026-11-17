import { expect, test } from '@playwright/test';

/**
 * Fullscreen of a viewer inside another element's shadow root. The button,
 * the context menu item and the light-DOM viewer are tested in the cross-port
 * suite (mapml-test core/fullscreenControl.test.js).
 *
 * Ported from MapML.js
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
});
