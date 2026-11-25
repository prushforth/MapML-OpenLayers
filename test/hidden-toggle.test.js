import { expect, test } from '@playwright/test';

/**
 * Runtime `hidden`-attribute toggling on `<map-layer>`.
 *
 * `hidden` controls presence in the layer control only (rendering follows
 * `checked`). Ported from MapML.js api/domApi-mapml-viewer.test.js (toggling a
 * layer's `hidden` adds/removes it from the control). Asserted against the
 * native OpenLayers layer-control DOM. The `<map-extent>` case moved to
 * mapml-test's cross-port suite, test/e2e/elements/map-extent/map-extent.test.js.
 */

// 1×1 transparent PNG so tile requests never hit the network.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/hidden-toggle.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(
      document
        .querySelector('mapml-viewer')
        ?.shadowRoot?.querySelector('.mapml-layer-control')
    )
  );
});

// Names of the layer items currently rendered in the control.
function layerItemNames(page) {
  return page.evaluate(() =>
    [
      ...document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelectorAll(
          'fieldset.mapml-layer-item .mapml-layer-item-name'
        )
    ].map((n) => n.textContent)
  );
}

test('a hidden map-layer is absent from the control until un-hidden', async ({
  page
}) => {
  expect(await layerItemNames(page)).toEqual(['Visible']);

  await page.evaluate(() =>
    document.querySelector('#hidden-layer').removeAttribute('hidden')
  );
  await expect.poll(() => layerItemNames(page)).toEqual(['Visible', 'Hidden']);

  // Re-hiding removes it again.
  await page.evaluate(() =>
    document.querySelector('#hidden-layer').setAttribute('hidden', '')
  );
  await expect.poll(() => layerItemNames(page)).toEqual(['Visible']);
});
