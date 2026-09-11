import { expect, test } from '@playwright/test';

/**
 * The `opacity` attribute on `<map-layer>`.
 *
 * Ported from MapML.js layers/layerOpacityAttribute.test.js. MapML.js records
 * the value in `_opacity` and cascades it to the layer's Leaflet `_layer`; the
 * OpenLayers analog is the layer's `ol/layer/Group` (`_layerGroup`), so
 * assertions read `_layerGroup.getOpacity()` and the `opacity` property. Covers
 * the initial attribute, runtime attribute changes, and the layer-control
 * opacity slider staying in sync.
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
  await page.goto('/test/fixtures/layer-opacity.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('#translucent')?._layerGroup)
  );
});

// Read a layer group's current opacity by element id.
function groupOpacity(page, id) {
  return page.evaluate(
    (layerId) => document.querySelector(layerId)._layerGroup.getOpacity(),
    id
  );
}

test('the initial opacity attribute is applied to the layer group and property', async ({
  page
}) => {
  expect(await groupOpacity(page, '#translucent')).toBe(0.8);
  expect(
    await page.evaluate(() => document.querySelector('#translucent').opacity)
  ).toBe(0.8);
  // No attribute -> defaults to fully opaque.
  expect(await groupOpacity(page, '#opaque')).toBe(1);
});

test('changing the opacity attribute at runtime updates the layer group', async ({
  page
}) => {
  await page.evaluate(() =>
    document.querySelector('#translucent').setAttribute('opacity', '0.5')
  );
  await expect.poll(() => groupOpacity(page, '#translucent')).toBe(0.5);

  // The property setter reflects to the attribute and takes effect too.
  await page.evaluate(() => {
    document.querySelector('#opaque').opacity = 0.2;
  });
  await expect.poll(() => groupOpacity(page, '#opaque')).toBe(0.2);
});

test('the layer-control opacity slider matches the layer opacity', async ({
  page
}) => {
  // Slider value for a given layer id.
  const sliderValue = (id) =>
    page.evaluate(
      (layerId) => document.querySelector(layerId)._opacitySlider?.value,
      id
    );

  await expect.poll(() => sliderValue('#translucent')).toBe('0.8');
  await expect.poll(() => sliderValue('#opaque')).toBe('1');

  // Moving the slider cascades opacity to the group.
  await page.evaluate(() => {
    const layer = document.querySelector('#translucent');
    layer._opacitySlider.value = '0.4';
    layer._opacitySlider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(() => groupOpacity(page, '#translucent')).toBe(0.4);
});
