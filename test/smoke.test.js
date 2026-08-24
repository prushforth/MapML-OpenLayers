import { expect, test } from '@playwright/test';

/**
 * Phase 1 smoke tests. These prove the tooling is wired up (Vite serves the
 * demo, the ESM entry loads, the custom elements upgrade) and that the viewer
 * creates a native OpenLayers map that renders a raster tile layer in each of
 * the four MapML projections.
 */

// 1×1 transparent PNG served for every tile request so the tests never hit the
// network and a canvas is produced regardless of the tile service.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

test.describe('Phase 1 scaffold', () => {
  test('mapml-viewer custom element is defined', async ({ page }) => {
    await page.goto('/demo/', { waitUntil: 'load' });
    const defined = await page.evaluate(() =>
      Boolean(customElements.get('mapml-viewer'))
    );
    expect(defined).toBe(true);
  });

  test('mapml-viewer renders its shadow-root container', async ({ page }) => {
    await page.goto('/demo/', { waitUntil: 'load' });
    const hasContainer = await page.evaluate(() => {
      const el = document.querySelector('mapml-viewer');
      return Boolean(el && el.shadowRoot?.querySelector('.mapml-container'));
    });
    expect(hasContainer).toBe(true);
  });

  test('mapml-viewer creates an OpenLayers map', async ({ page }) => {
    await page.goto('/demo/', { waitUntil: 'load' });
    const hasViewport = await page.evaluate(() => {
      const el = document.querySelector('mapml-viewer');
      return Boolean(
        el?.shadowRoot?.querySelector('.mapml-container .ol-viewport')
      );
    });
    expect(hasViewport).toBe(true);
  });

  const PROJECTIONS = [
    { name: 'OSMTILE', code: 'EPSG:3857' },
    { name: 'WGS84', code: 'EPSG:4326' },
    { name: 'CBMTILE', code: 'EPSG:3978' },
    { name: 'APSTILE', code: 'EPSG:5936' }
  ];

  for (const { name, code } of PROJECTIONS) {
    test(`renders a tile layer canvas in ${name}`, async ({ page }) => {
      await page.route('**/tiles/**', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'image/png',
          body: TILE_PNG
        })
      );
      await page.goto(`/test/fixtures/projection.html?proj=${name}`, {
        waitUntil: 'load'
      });
      await page.waitForFunction(() =>
        Boolean(
          document
            .querySelector('mapml-viewer')
            ?.shadowRoot?.querySelector('.mapml-container canvas')
        )
      );
      const state = await page.evaluate(() => {
        const el = document.querySelector('mapml-viewer');
        return {
          layers: el?._map?.getLayers().getLength(),
          code: el?._view?.getProjection().getCode()
        };
      });
      expect(state.layers).toBe(1);
      expect(state.code).toBe(code);
    });
  }
});
