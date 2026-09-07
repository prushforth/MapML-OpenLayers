import { expect, test } from '@playwright/test';

/**
 * Runtime `hidden`-attribute toggling on `<map-layer>` and `<map-extent>`.
 *
 * `hidden` controls presence in the layer control only (rendering follows
 * `checked`). Ported from MapML.js: the `<map-extent>` case from
 * layers/multipleExtentsOpacity.test.js (extents that start hidden are absent
 * from the grouped-extents fieldset, and appear once un-hidden), and the
 * `<map-layer>` case from api/domApi-mapml-viewer.test.js (toggling a layer's
 * `hidden` adds/removes it from the control). Asserted against the native
 * OpenLayers layer-control DOM.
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

// Child count of the grouped-extents fieldset for the layer named `label`.
function extentCount(page, label) {
  return page.evaluate((name) => {
    const items = [
      ...document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelectorAll('fieldset.mapml-layer-item')
    ];
    const item = items.find(
      (i) => i.querySelector('.mapml-layer-item-name')?.textContent === name
    );
    return (
      item?.querySelector('fieldset.mapml-layer-grouped-extents')
        ?.childElementCount ?? -1
    );
  }, label);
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

test('hidden map-extents are absent from the sublayers until un-hidden', async ({
  page
}) => {
  // Both extents start hidden -> empty grouped-extents fieldset.
  expect(await extentCount(page, 'Visible')).toBe(0);

  await page.evaluate(() => {
    for (const ext of document.querySelectorAll('#visible-layer > map-extent')) {
      ext.hidden = false;
    }
  });
  await expect.poll(() => extentCount(page, 'Visible')).toBe(2);
});
