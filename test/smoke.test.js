import { expect, test } from '@playwright/test';

/**
 * Phase 0 scaffold smoke tests. These prove the tooling is wired up: the
 * Vite dev server serves the demo, the ESM entry loads, and the
 * `<mapml-viewer>` custom element upgrades and renders its shadow container.
 * The OpenLayers map itself arrives in Phase 1.
 */
test.describe('Phase 0 scaffold', () => {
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
});
