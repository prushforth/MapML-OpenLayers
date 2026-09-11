import { expect, test } from '@playwright/test';

/**
 * The `opacity` attribute on `<map-extent>`.
 *
 * Ported from MapML.js layers/multipleExtentsOpacity.test.js. MapML.js records
 * the value in `_opacity` and cascades it to the extent's Leaflet
 * `_extentLayer`; the OpenLayers analog is the extent's `ol/layer/Group`
 * (`_extentGroup`), so assertions read `_extentGroup.getOpacity()` instead of a
 * DOM container's `style.opacity`. Covers the initial attribute, runtime
 * attribute changes, and the layer-control opacity slider staying in sync.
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
  await page.goto('/test/fixtures/extent-opacity.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('#ext-a')?._extentGroup)
  );
});

// Read an extent group's current opacity by element id.
function groupOpacity(page, id) {
  return page.evaluate(
    (extId) => document.querySelector(extId)._extentGroup.getOpacity(),
    id
  );
}

test('the initial opacity attribute is applied to the extent group', async ({
  page
}) => {
  expect(await groupOpacity(page, '#ext-a')).toBe(0.9);
  expect(await groupOpacity(page, '#ext-b')).toBe(0.3);
  // No attribute -> defaults to fully opaque.
  expect(await groupOpacity(page, '#ext-c')).toBe(1);
});

test('changing the opacity attribute at runtime updates the extent group', async ({
  page
}) => {
  await page.evaluate(() =>
    document.querySelector('#ext-a').setAttribute('opacity', '0.5')
  );
  await expect.poll(() => groupOpacity(page, '#ext-a')).toBe(0.5);

  // The property setter reflects to the attribute and takes effect too.
  await page.evaluate(() => {
    document.querySelector('#ext-b').opacity = 0.1;
  });
  await expect.poll(() => groupOpacity(page, '#ext-b')).toBe(0.1);
});

test('the layer-control opacity slider matches the extent opacity', async ({
  page
}) => {
  // Slider value for a given extent id in the grouped-extents fieldset.
  const sliderValue = (id) =>
    page.evaluate((extId) => {
      const ext = document.querySelector(extId);
      return ext._opacitySlider?.value;
    }, id);

  await expect.poll(() => sliderValue('#ext-a')).toBe('0.9');
  await expect.poll(() => sliderValue('#ext-b')).toBe('0.3');
  await expect.poll(() => sliderValue('#ext-c')).toBe('1');

  // Moving the slider cascades opacity to the group.
  await page.evaluate(() => {
    const ext = document.querySelector('#ext-a');
    ext._opacitySlider.value = '0.4';
    ext._opacitySlider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(() => groupOpacity(page, '#ext-a')).toBe(0.4);
});
