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
    return {
      hidden: el.hidden,
      text: el.querySelector('.mapml-popup-content')?.textContent ?? '',
      hasZoomLink: Boolean(el.querySelector('.mapml-zoom-link')),
      hasCloseButton: Boolean(el.querySelector('.mapml-popup-close-button'))
    };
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

test('clicking a feature opens a popup with its properties', async ({
  page
}) => {
  await page.evaluate(() => document.querySelector('#pt').click());
  const state = await popupState(page);
  expect(state.hidden).toBe(false);
  expect(state.text).toContain('Ottawa');
  expect(state.text).toContain('Canada');
  expect(state.hasZoomLink).toBe(true);
  expect(state.hasCloseButton).toBe(true);
});

test('clicking the same feature again closes the popup', async ({ page }) => {
  await page.evaluate(() => document.querySelector('#pt').click());
  expect((await popupState(page)).hidden).toBe(false);
  await page.evaluate(() => document.querySelector('#pt').click());
  expect((await popupState(page)).hidden).toBe(true);
});

test('the popup close button dismisses the popup', async ({ page }) => {
  await page.evaluate(() => document.querySelector('#pt').click());
  expect((await popupState(page)).hidden).toBe(false);
  await page.evaluate(() =>
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-popup-close-button')
      .click()
  );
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

test('the zoom-to-here link changes the view zoom', async ({ page }) => {
  await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    viewer.map.getView().setZoom(6);
    document.querySelector('#pt').click();
    viewer.shadowRoot.querySelector('.mapml-zoom-link').click();
  });
  // #pt declares zoom="2", so zoomTo() returns the view to zoom 2.
  const zoom = await page.evaluate(() =>
    Math.round(document.querySelector('mapml-viewer').map.getView().getZoom())
  );
  expect(zoom).toBe(2);
  // The popup closes after zooming.
  expect((await popupState(page)).hidden).toBe(true);
});
