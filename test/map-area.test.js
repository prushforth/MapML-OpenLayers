import { expect, test } from '@playwright/test';

/**
 * `<area is="map-area">` — client-side image-map areas drawn on the map.
 *
 * Ported from MapML.js `src/map-area.js` (which ships no e2e test of its own)
 * following the scenarios of MapML-MapLibre's `tests/map-area.spec.ts`, but
 * asserting native OpenLayers state: one `ol/Feature` per `<area>` in a shared
 * vector layer that draws above the content layers, geometry converted from
 * the element's pixel `coords` against the initial view, and a style resolved
 * from the element's computed SVG properties.
 */

// 1×1 transparent PNG so tile requests never hit the network.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

// In-page helper: every ol/Feature that belongs to an <area is="map-area">.
const AREA_FEATURES = `() => {
  const map = document.querySelector('map[is="web-map"]').map;
  const out = [];
  for (const layer of map.getLayers().getArray()) {
    for (const f of layer.getSource?.()?.getFeatures?.() ?? []) {
      if (f._areaEl) out.push({ layer, feature: f });
    }
  }
  return out;
}`;

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/map-area.html', { waitUntil: 'load' });
  await expect
    .poll(async () =>
      page.evaluate(`(${AREA_FEATURES})().length`, { timeout: 10000 })
    )
    .toBe(4);
});

test('the map-area custom element is defined as a customized built-in', async ({
  page
}) => {
  const state = await page.evaluate(() => ({
    defined: Boolean(customElements.get('map-area')),
    isArea: document.querySelector('#rect-area') instanceof HTMLAreaElement,
    shape: document.querySelector('#rect-area').shape,
    // a bare <area is="map-area"> defaults to the whole map, per HTML
    defaultShape: document.createElement('area', { is: 'map-area' }).shape
  }));
  expect(state.defined).toBe(true);
  expect(state.isArea).toBe(true);
  expect(state.shape).toBe('rect');
  expect(state.defaultShape).toBe('default');
});

test('renders one feature per area in a layer above the content layers', async ({
  page
}) => {
  const state = await page.evaluate(`(() => {
    const entries = (${AREA_FEATURES})();
    const map = document.querySelector('map[is="web-map"]').map;
    const layers = new Set(entries.map((e) => e.layer));
    const areaLayer = entries[0].layer;
    return {
      count: entries.length,
      sharedLayer: layers.size === 1,
      zIndex: areaLayer.getZIndex(),
      // the content layers carry no zIndex of their own
      aboveContent: map
        .getLayers()
        .getArray()
        .filter((l) => l !== areaLayer)
        .every((l) => (l.getZIndex() ?? 0) < areaLayer.getZIndex()),
      types: entries.map((e) => [
        e.feature._areaEl.id,
        e.feature.getGeometry().getType()
      ])
    };
  })()`);
  expect(state.count).toBe(4);
  expect(state.sharedLayer).toBe(true);
  expect(state.zIndex).toBe(1000);
  expect(state.aboveContent).toBe(true);
  expect(state.types).toEqual([
    ['rect-area', 'Polygon'],
    ['circle-area', 'Circle'],
    ['poly-area', 'Polygon'],
    ['inert-area', 'Polygon']
  ]);
});

test('converts the pixel coords into map coordinates', async ({ page }) => {
  const state = await page.evaluate(`(() => {
    const map = document.querySelector('map[is="web-map"]').map;
    const byId = {};
    for (const e of (${AREA_FEATURES})()) byId[e.feature._areaEl.id] = e.feature;
    const rect = byId['rect-area'].getGeometry().getExtent();
    const topLeft = map.getCoordinateFromPixel([50, 50]);
    const bottomRight = map.getCoordinateFromPixel([200, 150]);
    const circle = byId['circle-area'].getGeometry();
    return {
      rect: rect.map((v) => Math.round(v)),
      expected: [topLeft[0], bottomRight[1], bottomRight[0], topLeft[1]].map(
        (v) => Math.round(v)
      ),
      circleCenter: circle.getCenter().map((v) => Math.round(v)),
      expectedCenter: map.getCoordinateFromPixel([380, 120]).map((v) => Math.round(v)),
      circleRadius: circle.getRadius(),
      expectedRadius: 60 * map.getView().getResolution(),
      polyRing: byId['poly-area'].getGeometry().getCoordinates()[0].length
    };
  })()`);
  expect(state.rect).toEqual(state.expected);
  expect(state.circleCenter).toEqual(state.expectedCenter);
  expect(state.circleRadius).toBeCloseTo(state.expectedRadius, 6);
  // 4 authored points + the closing coordinate
  expect(state.polyRing).toBe(5);
});

test('derives the style from the computed style of the area element', async ({
  page
}) => {
  const style = await page.evaluate(`(() => {
    const entries = (${AREA_FEATURES})();
    const s = entries[0].feature.getStyle();
    return {
      stroke: s.getStroke().getColor(),
      width: s.getStroke().getWidth(),
      fill: s.getFill().getColor()
    };
  })()`);
  expect(style.stroke).toBe('rgb(51, 136, 255)');
  expect(style.width).toBe(3);
  expect(style.fill).toBe('rgba(51, 136, 255, 0.3)');
});

test('hides the client-side image map poster once the map takes over', async ({
  page
}) => {
  const state = await page.evaluate(() => {
    const el = document.querySelector('map[is="web-map"]');
    return {
      isPoster: el.poster === document.querySelector('img[usemap]'),
      hidden: document.querySelector('img[usemap]').hasAttribute('hidden')
    };
  });
  expect(state.isPoster).toBe(true);
  expect(state.hidden).toBe(true);
});

test('activating a hit-tested area follows its href', async ({ page }) => {
  const opened = await page.evaluate(`(() => {
    const map = document.querySelector('map[is="web-map"]').map;
    const opened = [];
    window.open = (url) => opened.push(url);
    // The pixel is inside the authored rect coords 50,50,200,150.
    map.forEachFeatureAtPixel([125, 100], (f) => f._areaEl?._activate());
    return opened;
  })()`);
  expect(opened).toEqual(['https://example.com/rect']);
});

test('an area with no href is inert', async ({ page }) => {
  const opened = await page.evaluate(`(() => {
    const opened = [];
    window.open = (url) => opened.push(url);
    document.querySelector('#inert-area')._activate();
    return opened;
  })()`);
  expect(opened).toEqual([]);
});

test('removing an area removes its feature, and the last one its layer', async ({
  page
}) => {
  const after = await page.evaluate(`(() => {
    const map = document.querySelector('map[is="web-map"]').map;
    const before = map.getLayers().getLength();
    document.querySelector('#rect-area').remove();
    const remaining = (${AREA_FEATURES})().map((e) => e.feature._areaEl.id);
    for (const id of ['#circle-area', '#poly-area', '#inert-area'])
      document.querySelector(id).remove();
    return {
      remaining,
      layerRemoved: map.getLayers().getLength() === before - 1,
      features: (${AREA_FEATURES})().length
    };
  })()`);
  expect(after.remaining).toEqual(['circle-area', 'poly-area', 'inert-area']);
  expect(after.layerRemoved).toBe(true);
  expect(after.features).toBe(0);
});
