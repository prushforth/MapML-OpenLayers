import { expect, test } from '@playwright/test';

/**
 * Ported from MapML.js
 * `test/e2e/elements/map-a/map-a-inline-or-remote-templated.test.js`: a
 * `<map-a href>` wrapping a `<map-geometry>` must render (and hyperlink) the
 * feature no matter where the markup came from — authored inline, fetched by a
 * remote `<map-layer src>`, or grafted into a templated
 * `<map-link rel=features>` shadow root, inline or remote.
 *
 * Upstream asserts each `<map-feature>` has a Leaflet SVG `_groupEl`; the OL
 * analog is the `ol/Feature` the element contributes to its layer
 * (`featureEl._olFeature`).
 */

// Counts read from one of the four content roots holding <map-feature>s: the
// light DOM for an inline layer, the shadow root for a remote layer or for a
// templated <map-link rel=features>.
function rootStats(page, key) {
  return page.evaluate((k) => {
    const layer = (id) => document.querySelector(`[data-testid="${id}"]`);
    const featuresLink = (host) =>
      host?.querySelector('map-link[rel=features]')?.shadowRoot;
    const root = {
      'inline-features': layer('inline-features'),
      'remote-features': layer('remote-features')?.shadowRoot,
      'inline-templated': featuresLink(layer('inline-templated')),
      'remote-templated': featuresLink(layer('remote-templated')?.shadowRoot)
    }[k];
    if (!root) return null;
    const features = Array.from(root.querySelectorAll('map-feature'));
    return {
      features: features.length,
      hyperlinks: root.querySelectorAll('map-feature:has(map-a)').length,
      rendered: features.filter((f) => f._olFeature).length,
      linked: features.filter((f) => f._olFeature?._featureLink).length
    };
  }, key);
}

const contentLocations = [
  'inline-features',
  'remote-features',
  'inline-templated',
  'remote-templated'
];

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/map-a-templated.html', { waitUntil: 'load' });
  // Ready once every layer (inline, remote, and both templated links) has
  // grafted and rendered its two features.
  for (const key of contentLocations) {
    await expect
      .poll(async () => (await rootStats(page, key))?.rendered)
      .toBe(2);
  }
});

for (const key of contentLocations) {
  test(`${key}: map-a-wrapped map-geometry creates a rendered hyperlink`, async ({
    page
  }) => {
    const stats = await rootStats(page, key);
    expect(stats.features).toBe(2);
    // one of them wraps its map-geometry in a map-a
    expect(stats.hyperlinks).toBe(1);
    // all features are rendered, linked or not
    expect(stats.rendered).toBe(stats.features);
    // and the linked one carries the parsed link on its ol/Feature
    expect(stats.linked).toBe(1);
  });
}

test('a linked feature is exposed as a link named by its map-featurecaption', async ({
  page
}) => {
  await expect(page.getByRole('link', { name: 'Long href' })).toHaveCount(1);
});

test('Long map-a href is actionable, does not cause client to hang', async ({
  page
}) => {
  const longUrl =
    'http://localhost:8080/geoserver/tiger/wms?service=WMS&version=1.1.0&request=GetMap&layers=tiger%3Atiger_roads&bbox=-74.02722%2C40.684221%2C-73.907005%2C40.878178&width=476&height=768&srs=EPSG%3A4326&styles=&format=text%2Fmapml';
  // remove the top three layers (the bottom layer has the long href)
  for (const id of [
    'remote-templated',
    'inline-templated',
    'remote-features'
  ]) {
    await page.getByTestId(id).evaluate((layer) => layer.remove());
  }
  const aWithLongHref = page.getByRole('link', { name: 'Long href' });
  // The focus proxies are pointer-events:none (the canvas below them takes the
  // pointer), so bypass the hit-target check; the mouse still lands on the
  // feature's pixel, which is what the hover preview hit-tests.
  await aWithLongHref.hover({ force: true });
  await expect
    .poll(() => page.locator('.mapml-link-preview > p').innerText())
    .toEqual(longUrl);
});
