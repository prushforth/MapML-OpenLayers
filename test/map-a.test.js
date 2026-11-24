import { expect, test } from '@playwright/test';

/**
 * Phase 11: `<map-a>` feature links. A `<map-a href>` wrapping a
 * `<map-geometry>` turns the rendered feature into a hyperlink. Ported/adapted
 * from MapML.js `test/e2e/elements/map-a/*` and `test/e2e/core/featureLinks`,
 * asserting native OpenLayers state (the ol/Feature's `_featureLink`) instead
 * of Leaflet SVG paths.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/map-a.html', { waitUntil: 'load' });
  await page.waitForFunction(() => {
    const layer = document.querySelector('#link-layer');
    return layer?._mapmlvectors?.getSource().getFeatures().length === 4;
  });
});

test('map-a element upgrades and link features render with a _featureLink', async ({
  page
}) => {
  const hyperlinkCount = await page.evaluate(
    () => document.querySelectorAll('map-feature:has(map-a)').length
  );
  expect(hyperlinkCount).toBe(3);

  // Every feature (linked or not) is rendered; the three linked ones carry a
  // `_featureLink` on their ol/Feature.
  const state = await page.evaluate(() => {
    const feats = document
      .querySelector('#link-layer')
      ._mapmlvectors.getSource()
      .getFeatures();
    return {
      rendered: feats.length,
      linked: feats.filter((f) => f._featureLink).length,
      htmlLink: feats.find((f) => f._featureEl.id === 'link-html')
        ?._featureLink
    };
  });
  expect(state.rendered).toBe(4);
  expect(state.linked).toBe(3);
  expect(state.htmlLink).toMatchObject({
    url: 'https://example.org/roads',
    target: '_blank',
    type: 'text/html'
  });
});

test('following a link marks it visited', async ({ page }) => {
  await page.evaluate(() => {
    return new Promise((resolve) => {
      window.open = (url) => {
        resolve(url);
        return null;
      };
      document.querySelector('#link-html').click();
    });
  });

  const visited = await page.evaluate(
    () =>
      document.querySelector('#link-html')._olFeature._featureLink.visited ===
      true
  );
  expect(visited).toBe(true);
});

test('Util._handleLink ignores an unsafe javascript: URL', async ({ page }) => {
  const result = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const warnings = [];
    const orig = console.warn;
    console.warn = (msg) => warnings.push(msg);
    const before = viewer.querySelectorAll('map-layer').length;
    window.M.Util._handleLink(
      { url: 'javascript:alert(1)' },
      viewer,
      viewer.querySelector('#link-layer')
    );
    const after = viewer.querySelectorAll('map-layer').length;
    console.warn = orig;
    return { warned: warnings.some((w) => /unsafe URL/.test(w)), before, after };
  });
  expect(result.warned).toBe(true);
  expect(result.after).toBe(result.before);
});
