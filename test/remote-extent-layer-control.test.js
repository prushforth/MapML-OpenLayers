import { expect, test } from '@playwright/test';

/**
 * Regression: a remote `<map-layer src>` grafts its content into the layer's
 * shadow root, so the layer control must query extents there. It used to use
 * `:scope > map-extent` against the light DOM only — `:scope` never matches a
 * ShadowRoot — so remote extents (and their `<map-select>` settings blocks)
 * were silently missing from the layer control.
 */

const IMAGE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

test.beforeEach(async ({ page }) => {
  await page.route('**/wms/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: IMAGE_PNG })
  );
  await page.goto('/test/fixtures/remote-image-select.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() =>
    Boolean(
      document
        .querySelector('map-layer')
        .shadowRoot?.querySelector('map-extent')
    )
  );
});

test('a remote layer contributes its extent to the layer control', async ({
  page
}) => {
  const extents = page.locator('fieldset.mapml-layer-extent');
  await expect(extents).toHaveCount(1);
  await expect(extents.locator('.mapml-extent-item-name')).toHaveText(
    'Remote WMS'
  );
});

test("a remote extent's map-select renders in the extent settings", async ({
  page
}) => {
  const selectBlock = page
    .locator(
      'fieldset.mapml-layer-extent .mapml-layer-item-settings details.mapml-layer-item-details'
    )
    .filter({ has: page.locator('select') });
  await expect(selectBlock).toHaveCount(1);
  await expect(selectBlock.locator('summary label')).toHaveText('style');
  await expect(selectBlock.locator('select option')).toHaveCount(2);
});

test('changing the remote select redraws the image with the new STYLES', async ({
  page
}) => {
  const request = page.waitForRequest((r) =>
    r.url().includes('STYLES=NFDB_points_by_cause')
  );
  await page.evaluate(() => {
    const select = document
      .querySelector('map-layer')
      .shadowRoot.querySelector('map-select').htmlselect;
    select.value = 'NFDB_points_by_cause';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await request;
});
