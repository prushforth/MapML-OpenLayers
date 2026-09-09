import { expect, test } from '@playwright/test';

/**
 * Within one `<map-layer>`, a `<map-extent>` (tile) followed by `<map-feature>`s
 * must render in document order: the tile layer beneath, the features above.
 * OL orders sibling layers in a group by zIndex, so the feature layer's zIndex
 * must exceed the extent group's. Regression for the canada.mapml case where
 * features drew under the extent.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/extent-feature-order.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() => {
    const layer = document.querySelector('#mix');
    return layer?._mapmlvectors?.getSource().getFeatures().length === 2;
  });
});

test('features render above a preceding extent (document order)', async ({
  page
}) => {
  const { featureZ, extentZ } = await page.evaluate(() => {
    const layer = document.querySelector('#mix');
    const extent = layer.querySelector('map-extent');
    return {
      featureZ: layer._mapmlvectors.getZIndex(),
      extentZ: extent._extentGroup.getZIndex()
    };
  });
  expect(extentZ).toBe(1);
  expect(featureZ).toBeGreaterThan(extentZ);
});
