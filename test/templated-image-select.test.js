import { expect, test } from '@playwright/test';

/**
 * Regression for a WMS `<map-link rel="image">` whose `tref` includes a
 * `<map-select>` variable (e.g. `STYLES={style}`). The select is transcribed
 * to a real `<select>` (`htmlselect`) whose current value substitutes into the
 * request; previously the missing element crashed the image loader with
 * "Cannot read properties of undefined (reading 'value')".
 */

const IMAGE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

let requestedUrls;

test.beforeEach(async ({ page }) => {
  requestedUrls = [];
  await page.route('**/wms/**', (route) => {
    requestedUrls.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: IMAGE_PNG
    });
  });
  await page.goto('/test/fixtures/templated-image-select.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('map-link[rel=image]')?._layer)
  );
});

test('map-select transcribes to a real select exposing the current value', async ({
  page
}) => {
  const value = await page.evaluate(
    () => document.querySelector('map-select').htmlselect?.value
  );
  expect(value).toBe('NFDB_points_by_size');
});

test('the selected style substitutes into the image request', async () => {
  await expect.poll(() => requestedUrls.length).toBeGreaterThan(0);
  const params = new URL(requestedUrls[0]).searchParams;
  expect(params.get('STYLES')).toBe('NFDB_points_by_size');
  expect(Number(params.get('WIDTH'))).toBeGreaterThan(0);
  const bbox = new URL(requestedUrls[0]).searchParams
    .get('BBOX')
    .split(',')
    .map(Number);
  expect(bbox.every((n) => Number.isFinite(n))).toBe(true);
});

test('map-select renders a details/summary/select block in the extent settings', async ({
  page
}) => {
  const selectDetails = page.locator(
    'fieldset.mapml-layer-extent .mapml-layer-item-settings details.mapml-layer-item-details'
  );
  // opacity <details> + the <map-select> <details>
  await expect(selectDetails).toHaveCount(2);
  const selectBlock = selectDetails.filter({ has: page.locator('select') });
  await expect(selectBlock).toHaveCount(1);
  await expect(selectBlock.locator('summary label')).toHaveText('style');
  await expect(selectBlock.locator('select option')).toHaveCount(2);
  // The summary <label> is made click-through via pointer-events:none (ported
  // from MapML.js) so clicking the name toggles the <details>.
  await expect(selectBlock.locator('summary label')).toHaveCSS(
    'pointer-events',
    'none'
  );
});

test('clicking the select summary label toggles the details open', async ({
  page
}) => {
  await page.locator('.mapml-layer-control').hover();
  const layerItem = page.locator('fieldset.mapml-layer-item').first();
  await layerItem
    .locator(
      '> .mapml-layer-item-properties .mapml-layer-item-settings-control'
    )
    .click();
  const extentItem = layerItem.locator('fieldset.mapml-layer-extent').first();
  await extentItem
    .locator(
      '> .mapml-layer-item-properties .mapml-layer-item-settings-control'
    )
    .click();
  const selectBlock = extentItem
    .locator('.mapml-layer-item-settings details.mapml-layer-item-details')
    .filter({ has: page.locator('select') });
  await expect(selectBlock).not.toHaveAttribute('open');
  // Click at the label's position; pointer-events:none passes it to the summary.
  await selectBlock.locator('summary').click();
  await expect(selectBlock).toHaveAttribute('open');
});

test('changing the select value redraws the image with the new STYLES', async ({
  page
}) => {
  await expect.poll(() => requestedUrls.length).toBeGreaterThan(0);
  const before = requestedUrls.length;
  // The transcribed <select> lives in the extent settings panel; a user
  // change fires the map-select handler that redraws the extent's links.
  await page.evaluate(() => {
    const select = document.querySelector('map-select').htmlselect;
    select.value = 'NFDB_points_by_cause';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect.poll(() => requestedUrls.length).toBeGreaterThan(before);
  const latest = requestedUrls[requestedUrls.length - 1];
  expect(new URL(latest).searchParams.get('STYLES')).toBe(
    'NFDB_points_by_cause'
  );
});

test('arrow keys change the focused select value instead of panning the map', async ({
  page
}) => {
  // Reveal the select and focus it (the map lives in the viewer's shadow root,
  // so OL's keyboard listener is on the host and the keydown is retargeted).
  await page.evaluate(() => {
    const select = document.querySelector('map-select').htmlselect;
    let node = select.parentElement;
    while (node) {
      if (node.tagName === 'DETAILS') node.open = true;
      if (node.hidden) node.hidden = false;
      if (node.classList?.contains('mapml-layer-control')) {
        node.classList.add('leaflet-control-layers-expanded');
      }
      node = node.parentElement;
    }
    select.focus();
  });
  await page.waitForFunction(() => {
    const sel = document.querySelector('map-select').htmlselect;
    return sel.getRootNode().activeElement === sel;
  });
  const centerBefore = await page.evaluate(() =>
    document.querySelector('mapml-viewer')._map.getView().getCenter()
  );
  await page.keyboard.press('ArrowDown');
  const value = await page.evaluate(
    () => document.querySelector('map-select').htmlselect.value
  );
  expect(value).toBe('NFDB_points_by_cause');
  const centerAfter = await page.evaluate(() =>
    document.querySelector('mapml-viewer')._map.getView().getCenter()
  );
  expect(centerAfter).toEqual(centerBefore);
});
