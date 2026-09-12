import { expect, test } from '@playwright/test';

/**
 * Within one `<map-layer>`, a `<map-extent>` (tile) followed by `<map-feature>`s
 * must render in document order: the tile layer beneath, the features above.
 * MapML content layers carry no explicit zIndex, so OL orders sibling layers in
 * a group by collection order, which is kept in document order. Regression for
 * the canada.mapml case where features drew under the extent.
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
  // Content layers carry no explicit zIndex; render order is the layer group's
  // collection order. The feature layer must come AFTER the extent group so it
  // renders on top.
  const { extentIndex, featureIndex } = await page.evaluate(() => {
    const layer = document.querySelector('#mix');
    const extent = layer.querySelector('map-extent');
    const arr = layer._layerGroup.getLayers().getArray();
    return {
      extentIndex: arr.indexOf(extent._extentGroup),
      featureIndex: arr.indexOf(layer._mapmlvectors)
    };
  });
  expect(extentIndex).toBeGreaterThanOrEqual(0);
  expect(featureIndex).toBeGreaterThan(extentIndex);
});
