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

// Viewport pixel of a feature's geometry centre.
async function featurePixel(page, id) {
  return page.evaluate((fid) => {
    const viewer = document.querySelector('mapml-viewer');
    const feat = viewer
      .querySelector('#link-layer')
      ._mapmlvectors.getSource()
      .getFeatures()
      .find((f) => f._featureEl.id === fid);
    const [minX, minY, maxX, maxY] = feat.getGeometry().getExtent();
    return viewer.map.getPixelFromCoordinate([
      (minX + maxX) / 2,
      (minY + maxY) / 2
    ]);
  }, id);
}

function linkPreview(page) {
  return page.evaluate(() => {
    const el = document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-link-preview');
    return { hidden: el.hidden, text: el.querySelector('p').textContent };
  });
}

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

test('hovering a linked feature shows the resolved href preview', async ({
  page
}) => {
  const [x, y] = await featurePixel(page, 'link-html');
  await page.mouse.move(x, y);
  await expect.poll(async () => (await linkPreview(page)).hidden).toBe(false);
  expect((await linkPreview(page)).text).toBe('https://example.org/roads');

  // Moving off the feature hides the preview again.
  await page.mouse.move(x + 250, y + 250);
  await expect.poll(async () => (await linkPreview(page)).hidden).toBe(true);
});

test('clicking a pan link (#z,lon,lat) recentres the map', async ({ page }) => {
  await page.evaluate(() => document.querySelector('#link-pan').click());
  await expect
    .poll(() =>
      page.evaluate(() => document.querySelector('mapml-viewer').zoom)
    )
    .toBe(6);
  const { lat, lon } = await page.evaluate(() => {
    const v = document.querySelector('mapml-viewer');
    return { lat: v.lat, lon: v.lon };
  });
  expect(lat).toBeCloseTo(46, 0);
  expect(lon).toBeCloseTo(-63, 0);
});

test('clicking a text/html target=_blank link opens a new window, no popup', async ({
  page
}) => {
  const opened = await page.evaluate(() => {
    return new Promise((resolve) => {
      window.open = (url) => {
        resolve(url);
        return null;
      };
      document.querySelector('#link-html').click();
    });
  });
  expect(opened).toBe('https://example.org/roads');

  // A linked feature traverses instead of opening its properties popup.
  const popupHidden = await page.evaluate(
    () =>
      document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.mapml-popup').hidden
  );
  expect(popupHidden).toBe(true);

  // The link is marked visited.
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
