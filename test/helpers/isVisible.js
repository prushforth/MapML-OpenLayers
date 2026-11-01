import { expect, test } from '@playwright/test';

/**
 * Shared "layer goes disabled when it is out of zoom range" assertions, ported
 * from MapML.js `test/e2e/layers/general/isVisible.js` (which each layer-type
 * suite invokes as `isVisible.test(fixture, zoomIn, zoomOut)`).
 *
 * Upstream clicks the zoom control N times and reads the layer-control label's
 * `style.fontStyle`; here the map is driven with `zoomTo` (synthetic clicks on
 * animated controls are flaky in this environment) and the same layer-control
 * label is read from its computed style, alongside the reflected `disabled`
 * attribute and the control checkbox that `toggleLayerControlDisabled` drives.
 *
 * Call from inside a suite whose `beforeEach` has already navigated to the
 * fixture and waited for the layer to render.
 */
export function isVisibleTests({
  layerSelector,
  lat,
  lon,
  zoomOk,
  zoomIn,
  zoomOut
}) {
  test.describe(`disabled state for ${layerSelector}`, () => {
    // _validateDisabled is deferred with setTimeout(0) behind a moveend, so
    // give the cascade a beat to settle before reading the control.
    const read = async (page) => {
      await page.waitForTimeout(200);
      return page.evaluate((selector) => {
        const layer = document.querySelector(selector);
        return {
          disabled: layer.hasAttribute('disabled'),
          fontStyle: getComputedStyle(layer._layerControlLabel).fontStyle,
          checkboxDisabled: layer._layerControlCheckbox.disabled,
          opacitySliderDisabled: layer._opacitySlider.disabled
        };
      }, layerSelector);
    };

    const zoomTo = (page, zoom) =>
      page
        .locator('mapml-viewer')
        .evaluate((m, z) => m.zoomTo(z.lat, z.lon, z.zoom), { lat, lon, zoom });

    // Upstream's isVisible fixtures each carry a second "Static MapML with
    // tiles" layer (zoom min=0,max=10) for this: the map's zoom range is its
    // layers' (MapML.js `setMapMinAndMaxZoom`), so without one the map can't
    // be zoomed out of the tested layer's range at all. Appended last, so it
    // never matches `layerSelector`; max=18 covers every caller's `zoomIn`.
    test.beforeEach(async ({ page }) => {
      await page.locator('mapml-viewer').evaluate(async (viewer) => {
        const layer = document.createElement('map-layer');
        layer.setAttribute('label', 'Static MapML with tiles');
        layer.setAttribute('checked', '');
        layer.innerHTML = `
          <map-meta name="zoom" content="min=0,max=18"></map-meta>
          <map-meta name="projection" content="${viewer.projection}"></map-meta>
          <map-tile zoom="0" row="0" col="0"
            src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="></map-tile>`;
        viewer.appendChild(layer);
        await layer.whenReady();
      });
      await expect
        .poll(() =>
          page
            .locator('mapml-viewer')
            .evaluate((viewer) => viewer.map.getView().getMaxZoom())
        )
        .toBeGreaterThanOrEqual(18);
    });

    test('layer control is not italicized while the layer is in zoom range', async ({
      page
    }) => {
      const state = await read(page);
      expect(state.disabled).toBe(false);
      expect(state.fontStyle).toBe('normal');
      expect(state.checkboxDisabled).toBe(false);
      expect(state.opacitySliderDisabled).toBe(false);
    });

    test('layer is disabled and italicized when zoomed in past its max zoom', async ({
      page
    }) => {
      await zoomTo(page, zoomIn);
      const state = await read(page);
      expect(state.disabled).toBe(true);
      expect(state.fontStyle).toBe('italic');
      expect(state.checkboxDisabled).toBe(true);
      expect(state.opacitySliderDisabled).toBe(true);

      // ...and re-enabled on the way back, so `disabled` is not sticky.
      await zoomTo(page, zoomOk);
      const back = await read(page);
      expect(back.disabled).toBe(false);
      expect(back.fontStyle).toBe('normal');
      expect(back.checkboxDisabled).toBe(false);
    });

    if (zoomOut !== undefined) {
      test('layer is disabled and italicized when zoomed out past its min zoom', async ({
        page
      }) => {
        await zoomTo(page, zoomOut);
        const state = await read(page);
        expect(state.disabled).toBe(true);
        expect(state.fontStyle).toBe('italic');
        expect(state.checkboxDisabled).toBe(true);
        expect(state.opacitySliderDisabled).toBe(true);
      });
    }
  });
}
