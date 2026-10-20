import { expect, test } from '@playwright/test';

/**
 * `<map is="web-map">` — the legacy customized built-in viewer. Ported from
 * MapML.js `test/e2e/api/domApi-web-map.test.js` (and the `test/e2e/web-map`
 * fixtures), retargeted to native OpenLayers + DOM state.
 *
 * web-map shares the viewer core with `<mapml-viewer>` via `MapmlViewerMixin`;
 * because a `<map>` element can't host a shadow root, the map chrome lives on a
 * child `<div class="mapml-web-map">` whose (open) shadow root Playwright CSS
 * locators pierce automatically, so the same `.ol-viewport` /
 * `.mapml-layer-control` selectors as the `<mapml-viewer>` specs apply.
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
  await page.goto('/test/fixtures/web-map.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(
      document
        .querySelector('map[is="web-map"]')
        ?.querySelector('div.mapml-web-map')?.shadowRoot
    )
  );
});

test('the web-map custom element is defined as a customized built-in', async ({
  page
}) => {
  const defined = await page.evaluate(() =>
    Boolean(customElements.get('web-map'))
  );
  expect(defined).toBe(true);
});

test('hosts its shadow root and an OpenLayers viewport on the child div', async ({
  page
}) => {
  const state = await page.evaluate(() => {
    const el = document.querySelector('map[is="web-map"]');
    // web-map has no shadow root of its own; it lives on the child div.
    const div = el.querySelector('div.mapml-web-map');
    return {
      elHasShadow: Boolean(el.shadowRoot),
      renderRootIsDivShadow: el.renderRoot === div.shadowRoot,
      hasContainer: Boolean(div.shadowRoot.querySelector('.mapml-container')),
      hasViewport: Boolean(
        div.shadowRoot.querySelector('.mapml-container .ol-viewport')
      )
    };
  });
  expect(state.elHasShadow).toBe(false);
  expect(state.renderRootIsDivShadow).toBe(true);
  expect(state.hasContainer).toBe(true);
  expect(state.hasViewport).toBe(true);
});

test('sizes the <map> element from its width/height attributes', async ({
  page
}) => {
  const size = await page.evaluate(() => {
    const el = document.querySelector('map[is="web-map"]');
    const cs = getComputedStyle(el);
    return { width: cs.width, height: cs.height, w: el.width, h: el.height };
  });
  expect(size.width).toBe('600px');
  expect(size.height).toBe('400px');
  expect(size.w).toBe(600);
  expect(size.h).toBe(400);
});

test('creates an OpenLayers View in the projection named by the attribute', async ({
  page
}) => {
  const code = await page.evaluate(() => {
    const el = document.querySelector('map[is="web-map"]');
    return el.map.getView().getProjection().getCode();
  });
  expect(code).toBe('EPSG:3857');
});

test('sets the aria-label from the <map-caption>', async ({ page }) => {
  await expect(page.locator('map[is="web-map"]')).toHaveAttribute(
    'aria-label',
    'Web map caption'
  );
});

test('renders the layer control for a checked layer, hidden when the layer hides', async ({
  page
}) => {
  const layerControl = page.locator('.mapml-layer-control');
  await expect(layerControl).not.toHaveAttribute('hidden', '');

  // Hiding the only layer removes it from the control, which then disappears.
  await page.evaluate(() =>
    document.querySelector('map-layer').setAttribute('hidden', '')
  );
  await expect(layerControl).toHaveAttribute('hidden', '');

  await page.evaluate(() =>
    document.querySelector('map-layer').removeAttribute('hidden')
  );
  await expect(layerControl).not.toHaveAttribute('hidden', '');
});

test('removing the controls attribute hides the map controls', async ({
  page
}) => {
  const layerControl = page.locator('.mapml-layer-control');
  await expect(layerControl).not.toHaveAttribute('hidden', '');

  await page.evaluate(() =>
    document.querySelector('map[is="web-map"]').removeAttribute('controls')
  );
  await expect(page.locator('.mapml-layer-control')).toHaveAttribute(
    'hidden',
    ''
  );

  await page.evaluate(() =>
    document.querySelector('map[is="web-map"]').setAttribute('controls', '')
  );
  await expect(page.locator('.mapml-layer-control')).not.toHaveAttribute(
    'hidden',
    ''
  );
});

test('can be created programmatically with document.createElement', async ({
  page
}) => {
  const errorLogs = [];
  page.on('pageerror', (err) => errorLogs.push(err.message));

  const result = await page.evaluate(async () => {
    const map = document.createElement('map', { is: 'web-map' });
    map.setAttribute('is', 'web-map');
    map.setAttribute('lat', '45');
    map.setAttribute('lon', '-90');
    map.setAttribute('zoom', '2');
    map.setAttribute('width', '500');
    map.setAttribute('height', '500');
    map.setAttribute('projection', 'CBMTILE');
    map.setAttribute('controls', '');
    map.id = 'created';
    document.body.appendChild(map);
    // Wait for the async connectedCallback (projection defined) to build it.
    await new Promise((r) => setTimeout(r, 100));
    const el = document.getElementById('created');
    const div = el.querySelector('div.mapml-web-map');
    return {
      nodeName: el.nodeName,
      hasViewport: Boolean(div?.shadowRoot?.querySelector('.ol-viewport')),
      code: el.map?.getView().getProjection().getCode()
    };
  });

  expect(result.nodeName).toBe('MAP');
  expect(result.hasViewport).toBe(true);
  expect(result.code).toBe('EPSG:3978');
  expect(errorLogs).toEqual([]);
});

test('a programmatically created web-map with no layers has no layer control', async ({
  page
}) => {
  const hidden = await page.evaluate(async () => {
    const map = document.createElement('map', { is: 'web-map' });
    map.setAttribute('is', 'web-map');
    map.setAttribute('controls', '');
    map.id = 'nolayers';
    document.body.appendChild(map);
    await new Promise((r) => setTimeout(r, 100));
    const div = document
      .getElementById('nolayers')
      .querySelector('div.mapml-web-map');
    const lc = div.shadowRoot.querySelector('.mapml-layer-control');
    // No layers => either the control isn't present or it's hidden.
    return !lc || lc.hasAttribute('hidden');
  });
  expect(hidden).toBe(true);
});
