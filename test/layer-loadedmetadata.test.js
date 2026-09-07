import { expect, test } from '@playwright/test';

/**
 * Regression for the `<map-layer>` `loadedmetadata` event (ported from MapML.js
 * layer.js, re-using the HTMLMediaElement event name): it fires once at the end
 * of layer initialisation, and authors rely on it to know when the layer is
 * ready to mutate. Mirrors the `<map-feature>` API experiment
 * (experiments/api/map-feature): append an empty <map-layer>, wait for
 * `loadedmetadata`, then append a <map-feature> — which must render into the
 * layer's feature layer.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/layer-loadedmetadata.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
});

test('appending a map-layer fires loadedmetadata once it is ready', async ({
  page
}) => {
  const fired = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const layer = document.createElement('map-layer');
    layer.setAttribute('label', 'Empty');
    layer.setAttribute('checked', '');
    const meta = document.createElement('map-meta');
    meta.setAttribute('name', 'projection');
    meta.setAttribute('content', 'OSMTILE');
    layer.appendChild(meta);
    return new Promise((resolve) => {
      layer.addEventListener('loadedmetadata', (e) =>
        resolve({ detailTarget: e.detail.target === layer })
      );
      viewer.appendChild(layer);
    });
  });
  expect(fired.detailTarget).toBe(true);
});

test('a map-feature appended on loadedmetadata renders into the layer', async ({
  page
}) => {
  await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const layer = document.createElement('map-layer');
    layer.id = 'empty';
    layer.setAttribute('label', 'Empty');
    layer.setAttribute('checked', '');
    const meta = document.createElement('map-meta');
    meta.setAttribute('name', 'projection');
    meta.setAttribute('content', 'OSMTILE');
    layer.appendChild(meta);
    layer.addEventListener('loadedmetadata', () => {
      layer.insertAdjacentHTML(
        'beforeend',
        '<map-feature id="twohats" zoom="15">' +
          '<map-featurecaption>The Man With Two Hats</map-featurecaption>' +
          '<map-geometry cs="gcrs"><map-point>' +
          '<map-coordinates>-75.705278 45.397778</map-coordinates>' +
          '</map-point></map-geometry>' +
          '</map-feature>'
      );
    });
    viewer.appendChild(layer);
  });

  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .querySelector('#empty')
            ?._mapmlvectors?.getSource()
            .getFeatures().length ?? 0
      )
    )
    .toBe(1);
});
