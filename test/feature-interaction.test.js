import { expect, test } from '@playwright/test';

/**
 * Phase 5 feature interactivity slice. Verifies the map-level
 * `FeatureInteraction` handler: a hover tooltip carrying the feature caption,
 * and a click popup rendering `<map-properties>` plus a "zoom to here" link.
 * `#pt` ("Ottawa") is the only feature with a caption + properties.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/feature.html', { waitUntil: 'load' });
  await page.waitForFunction(() => {
    const layer = document.querySelector('#feature-layer');
    return layer?._mapmlvectors?.getSource().getFeatures().length === 4;
  });
});

// Pixel (relative to the viewport, which the map fills) of a feature's centre.
async function featurePixel(page, id) {
  return page.evaluate((fid) => {
    const viewer = document.querySelector('mapml-viewer');
    const layer = viewer.querySelector('map-layer');
    const feat = layer._mapmlvectors
      .getSource()
      .getFeatures()
      .find((f) => f._featureEl.id === fid);
    const [minX, minY, maxX, maxY] = feat.getGeometry().getExtent();
    return viewer.map.getPixelFromCoordinate([
      (minX + maxX) / 2,
      (minY + maxY) / 2
    ]);
  }, id);
}

function tooltipState(page) {
  return page.evaluate(() => {
    const el = document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-feature-tooltip');
    return { hidden: el.hidden, text: el.textContent };
  });
}

function popupState(page) {
  return page.evaluate(() => {
    const el = document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-popup');
    return { hidden: el.hidden };
  });
}

test('hovering a feature shows a tooltip with its caption', async ({
  page
}) => {
  const [x, y] = await featurePixel(page, 'pt');
  await page.mouse.move(x, y);
  await expect
    .poll(async () => (await tooltipState(page)).hidden)
    .toBe(false);
  expect((await tooltipState(page)).text).toBe('Ottawa');

  // Moving off the feature hides the tooltip again.
  await page.mouse.move(x + 200, y + 200);
  await expect.poll(async () => (await tooltipState(page)).hidden).toBe(true);
});

test('clicking the same feature again closes the popup', async ({ page }) => {
  await page.evaluate(() => document.querySelector('#pt').click());
  expect((await popupState(page)).hidden).toBe(false);
  await page.evaluate(() => document.querySelector('#pt').click());
  expect((await popupState(page)).hidden).toBe(true);
});

test('a map-feature dispatches a click event to addEventListener', async ({
  page
}) => {
  const fired = await page.evaluate(() => {
    const feat = document.querySelector('#pt');
    let count = 0;
    feat.addEventListener('click', () => count++);
    feat.click();
    return count;
  });
  expect(fired).toBe(1);
});

test('a feature without properties does not open a popup', async ({ page }) => {
  await page.evaluate(() => document.querySelector('#line').click());
  expect((await popupState(page)).hidden).toBe(true);
});
