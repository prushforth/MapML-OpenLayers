import { expect, test } from '@playwright/test';

/**
 * ScaleBar control — ported from MapML.js's mapml-viewerScale.test.js. That
 * upstream test asserts exact "N centimeters to <distance>" strings, but those
 * numbers derive from window.devicePixelRatio, which is unreliable in this
 * (port-forwarded) environment, so here we assert the control's structure and
 * a11y contract plus that it re-announces on zoom.
 *
 *   - a bottom-left tab-stop wrapper `.mapml-control-scale` holding an OL scale
 *     line (`.ol-scale-line-inner`),
 *   - a visually hidden `role=status aria-live` output
 *     (`.mapml-screen-reader-output-scale`) whose text spells the scale out in
 *     full words ("centimeters to ... meters/kilometers"),
 *   - the wrapper's `aria-label` matches that output,
 *   - zooming changes the announced distance,
 *   - `controlslist="noscale"` removes it.
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const scaleText = (page) =>
  page
    .locator('mapml-viewer')
    .evaluate(
      (v) =>
        v.shadowRoot.querySelector('.mapml-screen-reader-output-scale')
          ?.textContent
    );

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/scale.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
});

test('the scale bar renders bottom-left as a tab stop with a scale line', async ({
  page
}) => {
  const wrapper = page
    .locator('mapml-viewer')
    .locator('.mapml-control-scale');
  await expect(wrapper).toHaveAttribute('tabindex', '0');
  await expect(wrapper).toHaveAttribute('data-mapml-corner', 'bottom-left');
  // The OL scale line is rendered inside the wrapper.
  await expect(wrapper.locator('.ol-scale-line-inner')).toHaveCount(1);
});

test('the live region and aria-label spell the scale in full words', async ({
  page
}) => {
  // The output is populated on the next frame (setTimeout(0) in the control).
  await expect
    .poll(() => scaleText(page))
    .toMatch(/centimeters to .*(meters|kilometers)/);

  const label = await page
    .locator('mapml-viewer')
    .evaluate(
      (v) =>
        v.shadowRoot
          .querySelector('.mapml-control-scale')
          .getAttribute('aria-label')
    );
  expect(label).toBe(await scaleText(page));
});

test('zooming re-announces a different distance', async ({ page }) => {
  await expect.poll(() => scaleText(page)).toMatch(/centimeters to/);
  const before = await scaleText(page);

  await page.locator('mapml-viewer').evaluate((v) => {
    const view = v.map.getView();
    view.setZoom(view.getZoom() + 2);
  });
  await page.locator('mapml-viewer').evaluate((v) => {
    // Wait for a render + the moveend-driven update.
    v.map.renderSync();
  });

  await expect.poll(() => scaleText(page)).not.toBe(before);
  expect(await scaleText(page)).toMatch(/centimeters to/);
});

test('controlslist="noscale" hides the scale bar', async ({ page }) => {
  await expect(
    page.locator('mapml-viewer').locator('.mapml-control-scale')
  ).toBeVisible();

  await page
    .locator('mapml-viewer')
    .evaluate((v) => v.setAttribute('controlslist', 'noscale'));

  await expect(
    page.locator('mapml-viewer').locator('.mapml-control-scale')
  ).toBeHidden();
  // The live region lives in the map container rather than the control, so it
  // stays put — same as MapML.js, whose ScaleBar inserts it into map._container.
  await expect(
    page.locator('mapml-viewer').locator('.mapml-screen-reader-output-scale')
  ).toBeAttached();
});
