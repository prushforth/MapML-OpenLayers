import { expect, test } from '@playwright/test';

/**
 * Phase 9 styles slice. Verifies `<map-link rel="stylesheet">` feature styling:
 * the external CSS is imported into the layer's style container and resolved
 * onto the `ol/Feature` via the same probe mechanism as `<map-style>`.
 * Ported from MapML.js test/e2e/elements/map-link (stylesheet) scenarios.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/map-link-stylesheet.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() => {
    const layer = document.querySelector('#styled-layer');
    return layer?._mapmlvectors?.getSource().getFeatures().length === 1;
  });
});

test('an external stylesheet styles the classed feature', async ({ page }) => {
  // feature-style.css: .blue-line { stroke: blue } -> resolved rgb(0, 0, 255).
  await expect
    .poll(() =>
      page.evaluate(() => {
        const layer = document.querySelector('#styled-layer');
        const feat = layer._mapmlvectors.getSource().getFeatures()[0];
        return feat.getStyle().getStroke()?.getColor();
      })
    )
    .toBe('rgb(0, 0, 255)');
});
