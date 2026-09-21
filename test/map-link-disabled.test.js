import { expect, test } from '@playwright/test';

/**
 * Author-set `disabled` on a `<map-link>`, ported from MapML.js
 * `test/e2e/elements/map-link/map-link-disabled.test.js` (+ its
 * `map-link-disabled.html` fixture: inline tiles, inline templated+styled
 * features, inline image, remote queryable layer).
 *
 * Upstream asserts with screenshots; this port drives the same scenarios but
 * asserts native OpenLayers state — the renderer artefact `_disableLink` tears
 * down (`_layer` / `_featuresLayer` / the query shadow root), the resolved
 * `ol/style` of a styled feature, and the link/extent bounds.
 */

// 1×1 transparent PNG so tile + image requests never hit the network.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG })
  );
  await page.route('**/images/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG })
  );
  await page.goto('/test/fixtures/map-link-disabled.html', {
    waitUntil: 'load'
  });
  const viewer = page.locator('mapml-viewer');
  await viewer.evaluate((m) => m.whenReady());
  await viewer.evaluate((m) => m.whenLayersReady());
});

const setDisabled = (page, selector, value) =>
  page.evaluate(
    (s) => {
      const root = document.querySelector('#remote-queryable').shadowRoot;
      const link = document.querySelector(s.sel) ?? root.querySelector(s.sel);
      link.disabled = s.value;
    },
    { sel: selector, value }
  );

// The features/tile/image renderers rebuild on the next moveend, so poll.
const featureCount = (page) =>
  page.evaluate(() => {
    const link = document.querySelector('#restaurants_templated_link');
    return (
      link._featuresLayer
        ?.getLayer()
        .getLayers()
        .getArray()[0]
        ?.getSource()
        .getFeatures().length ?? 0
    );
  });

test('a rel=features link disabled by the author renders nothing and has no extent', async ({
  page
}) => {
  const initial = await page.evaluate(() => {
    const link = document.querySelector('#restaurants_templated_link');
    return {
      hasAttr: link.hasAttribute('disabled'),
      extent: link.extent,
      featuresLayer: Boolean(link._featuresLayer),
      shadowEmpty: !link.shadowRoot || link.shadowRoot.childElementCount === 0
    };
  });
  expect(initial.hasAttr).toBe(true);
  expect(initial.extent).toBeNull();
  expect(initial.featuresLayer).toBe(false);
  expect(initial.shadowEmpty).toBe(true);

  await setDisabled(page, '#restaurants_templated_link', false);
  await expect.poll(() => featureCount(page)).toBe(3);
  const enabled = await page.evaluate(
    () => document.querySelector('#restaurants_templated_link').extent
  );
  expect(enabled).not.toBeNull();

  // ...and disabling it again tears the features back down.
  await setDisabled(page, '#restaurants_templated_link', true);
  await expect.poll(() => featureCount(page)).toBe(0);
});

test('a rel=stylesheet link can be disabled and re-enabled by the author', async ({
  page
}) => {
  await setDisabled(page, '#restaurants_templated_link', false);
  await expect.poll(() => featureCount(page)).toBe(3);

  // restaurants.css: .restaurant { stroke: red }. A point's stroke lives on
  // the CircleStyle image, not the top-level style.
  const strokeColor = () =>
    page.evaluate(() => {
      const link = document.querySelector('#restaurants_templated_link');
      const feat = link._featuresLayer
        .getLayer()
        .getLayers()
        .getArray()[0]
        .getSource()
        .getFeatures()[0];
      const style = feat.getStyle();
      return style.getImage()?.getStroke()?.getColor() ?? null;
    });

  await expect.poll(strokeColor).toBe('rgb(255, 0, 0)');

  // Disabling the stylesheet drops the author rule; the probe then resolves the
  // MapML.js default (#3388ff).
  await setDisabled(page, '#restaurants_stylesheet', true);
  await expect.poll(strokeColor).toBe('rgb(51, 136, 255)');

  await setDisabled(page, '#restaurants_stylesheet', false);
  await expect.poll(strokeColor).toBe('rgb(255, 0, 0)');
});

test('a rel=tile link can be disabled and re-enabled by the author', async ({
  page
}) => {
  const tileLayer = () =>
    page.evaluate(() =>
      Boolean(document.querySelector('#tile_template')._layer)
    );
  const extentGroupSize = () =>
    page.evaluate(() =>
      document
        .querySelector('#inline_tiles map-extent')
        ._extentGroup.getLayers()
        .getLength()
    );

  expect(await tileLayer()).toBe(true);
  expect(await extentGroupSize()).toBe(1);

  await setDisabled(page, '#tile_template', true);
  await expect.poll(tileLayer).toBe(false);
  expect(await extentGroupSize()).toBe(0);

  await setDisabled(page, '#tile_template', false);
  await expect.poll(tileLayer).toBe(true);
  expect(await extentGroupSize()).toBe(1);
});

test('a rel=image link can be disabled and re-enabled by the author', async ({
  page
}) => {
  const imageLayer = () =>
    page.evaluate(() =>
      Boolean(document.querySelector('#inline-link1')._layer)
    );

  expect(await imageLayer()).toBe(true);

  await setDisabled(page, '#inline-link1', true);
  await expect.poll(imageLayer).toBe(false);

  await setDisabled(page, '#inline-link1', false);
  await expect.poll(imageLayer).toBe(true);
});

test('a rel=query link stops answering queries while disabled', async ({
  page
}) => {
  // Synthetic mouse coordinates are unreliable here, so drive OL's event
  // system directly (same approach as query.test.js).
  const clickCentre = () =>
    page.evaluate(() => {
      const map = document.querySelector('mapml-viewer').map;
      const coordinate = map.getView().getCenter();
      map.dispatchEvent({
        type: 'singleclick',
        coordinate,
        pixel: map.getPixelFromCoordinate(coordinate),
        originalEvent: new MouseEvent('click')
      });
    });
  const queriedFeatures = () =>
    page.evaluate(() => {
      const link = document
        .querySelector('#remote-queryable')
        .shadowRoot.querySelector('#query-link');
      return link.shadowRoot?.querySelectorAll('map-feature').length ?? 0;
    });

  await clickCentre();
  await expect.poll(queriedFeatures).toBe(1);

  await setDisabled(page, '#query-link', true);
  const emptied = await page.evaluate(() => {
    const link = document
      .querySelector('#remote-queryable')
      .shadowRoot.querySelector('#query-link');
    return {
      shadowEmpty: link.shadowRoot.querySelector('*') === null,
      templateVars: link._templateVars
    };
  });
  expect(emptied.shadowEmpty).toBe(true);
  expect(emptied.templateVars).toBeNull();

  await clickCentre();
  await expect.poll(queriedFeatures).toBe(0);

  await setDisabled(page, '#query-link', false);
  await clickCentre();
  await expect.poll(queriedFeatures).toBe(1);
});
