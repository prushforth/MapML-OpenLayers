import { expect, test } from '@playwright/test';

/**
 * Drop-a-layer-on-the-map slice. Ported from MapML.js
 * test/e2e/core/dragDrop.test.js (`<mapml-viewer>`) and
 * test/e2e/core/dragDropMap.test.js (`<map is="web-map">`, the same four
 * scenarios), plus drag.test.js's "Drag and drop of invalid HTML page".
 * Upstream counts layer-control `fieldset`s; this port asserts the same thing
 * plus the resulting `<map-layer>` elements, which is what actually changed.
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const GEOJSON =
  '{ "type": "FeatureCollection", "features": [ { "type": "Feature", "properties": {}, "geometry": { "coordinates": [ [ -79.81317924469873, 43.57621615843999 ], [ -80.67304547572238, 43.287051102433196 ] ], "type": "LineString" } } ] }';

const MAP_LAYER_MARKUP =
  '<map-layer label="Ottawa" checked> <map-meta name="projection" content="OSMTILE"></map-meta> <map-meta name="cs" content="gcrs"></map-meta> <map-feature> <map-featurecaption>Ottawa</map-featurecaption> <map-geometry> <map-point class="ottawa"> <map-coordinates>-75.697193 45.421530</map-coordinates> </map-point> </map-geometry> </map-feature> </map-layer>';

const hosts = [
  { name: 'mapml-viewer', fixture: 'drag-drop.html', selector: 'mapml-viewer' },
  {
    name: 'web-map',
    fixture: 'drag-drop-web-map.html',
    selector: 'map[is="web-map"]'
  }
];

// Drop `text` (as text/plain, the flavour a dragged link/selection carries) on
// the map element, the way a browser delivers a completed drag gesture.
async function drop(page, selector, text) {
  const dataTransfer = await page.evaluateHandle((t) => {
    const dt = new DataTransfer();
    dt.items.add(t, 'text/plain');
    return dt;
  }, text);
  await page.dispatchEvent(selector, 'drop', { dataTransfer });
}

const layerLabels = (page, selector) =>
  page.evaluate(
    (s) => document.querySelector(s).layers.map((l) => l.label),
    selector
  );

const controlLabels = (page, selector) =>
  page.evaluate(
    (s) =>
      [
        ...document
          .querySelector(s)
          .renderRoot.querySelectorAll(
            '.leaflet-control-layers-overlays > fieldset'
          )
      ].map((f) => f.querySelector('.mapml-layer-item-name').textContent),
    selector
  );

for (const host of hosts) {
  test.describe(`drag and drop layers onto ${host.name}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.route('**/tiles/**', (route) =>
        route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
      );
      await page.goto(`/test/fixtures/${host.fixture}`, {
        waitUntil: 'load'
      });
      await page.waitForFunction(
        (s) => Boolean(document.querySelector(s)?.map),
        host.selector
      );
      expect(await layerLabels(page, host.selector)).toEqual(['Base']);
    });

    test('dropping a MapML URL adds it as a remote <map-layer>', async ({
      page
    }) => {
      await drop(
        page,
        host.selector,
        new URL('/test/fixtures/remote-osmtile.mapml', page.url()).toString()
      );

      await expect
        .poll(() => layerLabels(page, host.selector))
        .toEqual(['Base', 'Remote OSMTILE']);
      await expect
        .poll(() => controlLabels(page, host.selector))
        .toEqual(['Base', 'Remote OSMTILE']);
      const src = await page.evaluate(
        (s) => document.querySelector(s).layers[1].src,
        host.selector
      );
      expect(src).toContain('/test/fixtures/remote-osmtile.mapml');
    });

    test('dropping GeoJSON adds a layer of features', async ({ page }) => {
      await drop(page, host.selector, GEOJSON);

      await expect.poll(() => layerLabels(page, host.selector)).toHaveLength(2);
      const geometries = await page.evaluate(
        (s) =>
          [
            ...document
              .querySelector(s)
              .layers[1].querySelectorAll('map-feature map-geometry > *')
          ].map((g) => g.nodeName.toLowerCase()),
        host.selector
      );
      expect(geometries).toEqual(['map-linestring']);
    });

    test('dropping <map-layer> markup appends it verbatim', async ({
      page
    }) => {
      await drop(page, host.selector, MAP_LAYER_MARKUP);

      await expect
        .poll(() => layerLabels(page, host.selector))
        .toEqual(['Base', 'Ottawa']);
      await expect
        .poll(() => controlLabels(page, host.selector))
        .toEqual(['Base', 'Ottawa']);
    });

    test('dropping invalid text adds no layer', async ({ page }) => {
      await drop(page, host.selector, 'This is an invalid layer yo!');

      await page.waitForTimeout(500);
      expect(await layerLabels(page, host.selector)).toEqual(['Base']);
      expect(await controlLabels(page, host.selector)).toEqual(['Base']);
    });

    test('dropping a URL that is not MapML leaves no layer behind', async ({
      page
    }) => {
      // Upstream drags "http://example.com" onto the map; the layer is added
      // optimistically and removed again when its content fails to load.
      await drop(
        page,
        host.selector,
        new URL('/test/fixtures/layer-control.html', page.url()).toString()
      );

      await page.waitForTimeout(1000);
      expect(await layerLabels(page, host.selector)).toEqual(['Base']);
      expect(await controlLabels(page, host.selector)).toEqual(['Base']);
    });

    test('dragover is cancelled so the map is a valid drop target', async ({
      page
    }) => {
      const prevented = await page.evaluate((s) => {
        const dt = new DataTransfer();
        dt.items.add('anything', 'text/plain');
        const event = new DragEvent('dragover', {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt
        });
        document.querySelector(s).dispatchEvent(event);
        return event.defaultPrevented;
      }, host.selector);
      expect(prevented).toBe(true);
    });
  });
}
