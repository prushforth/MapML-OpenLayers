import { expect, test } from '@playwright/test';
import { isVisibleTests } from './helpers/isVisible.js';

/**
 * Phase 8 remote-content slice 2. Adapted from MapML.js
 * `test/e2e/layers/templatedFeatures.test.js` (templated `<map-link
 * rel="features">`), asserting native OpenLayers + DOM state: on add the link
 * fetches its `text/mapml` response, grafts the returned `<map-feature>`s into
 * its OWN shadow root, and renders them into a `MapFeatureLayer` nested in the
 * extent's group.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/templated-features.html', {
    waitUntil: 'load'
  });
  // Ready once the features link has grafted its response into its shadow root.
  await page.waitForFunction(() => {
    const link = document.querySelector('map-link[rel=features]');
    return Boolean(
      link?.shadowRoot &&
        link.shadowRoot.querySelectorAll('map-feature').length > 0
    );
  });
});

test('the response features are grafted into the link shadow root', async ({
  page
}) => {
  const state = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=features]');
    return {
      hasShadow: link.shadowRoot !== null,
      featureCount: link.shadowRoot.querySelectorAll('map-feature').length,
      // the map-feature elements live in the LINK shadow root, not light DOM
      lightDOMFeatures: link.querySelectorAll('map-feature').length
    };
  });
  expect(state.hasShadow).toBe(true);
  expect(state.featureCount).toBe(3);
  expect(state.lightDOMFeatures).toBe(0);
});

test('the grafted features render into the extent feature layer', async ({
  page
}) => {
  const rendered = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=features]');
    const group = link._featuresLayer?.getLayer();
    const feats = group
      ? group
          .getLayers()
          .getArray()
          .flatMap((l) => (l.getSource ? l.getSource().getFeatures() : []))
      : [];
    return {
      hasLayer: Boolean(group),
      olFeatures: feats.length
    };
  });
  expect(rendered.hasLayer).toBe(true);
  expect(rendered.olFeatures).toBe(3);
});

test('the rendered features are hit-testable with a feature element link', async ({
  page
}) => {
  const linked = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=features]');
    const group = link._featuresLayer.getLayer();
    return group
      .getLayers()
      .getArray()
      .flatMap((l) => (l.getSource ? l.getSource().getFeatures() : []))
      .every((f) => f._featureEl?.nodeName === 'MAP-FEATURE');
  });
  expect(linked).toBe(true);
});

test('panning outside the extent clears the features; returning re-fetches them', async ({
  page
}) => {
  // Pan far away (into the Pacific) — the template extent no longer overlaps
  // the view, so the layer clears itself.
  await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const crs = window.M[viewer.projection];
    const p = crs.project({ lng: -140, lat: 45 });
    viewer.map.getView().setCenter([p.x, p.y]);
  });
  await page.waitForFunction(() => {
    const link = document.querySelector('map-link[rel=features]');
    const group = link._featuresLayer.getLayer();
    const n = group
      .getLayers()
      .getArray()
      .flatMap((l) => (l.getSource ? l.getSource().getFeatures() : [])).length;
    return n === 0;
  });
  const cleared = await page.evaluate(() => {
    const group = document
      .querySelector('map-link[rel=features]')
      ._featuresLayer.getLayer();
    return group
      .getLayers()
      .getArray()
      .flatMap((l) => (l.getSource ? l.getSource().getFeatures() : [])).length;
  });
  expect(cleared).toBe(0);

  // Pan back over the extent — features are re-fetched and re-rendered.
  await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const view = viewer.map.getView();
    const crs = window.M[viewer.projection];
    const p = crs.project({ lng: -75.2202344, lat: 45.505204 });
    view.setCenter([p.x, p.y]);
  });
  await page.waitForFunction(() => {
    const link = document.querySelector('map-link[rel=features]');
    const group = link._featuresLayer.getLayer();
    const n = group
      .getLayers()
      .getArray()
      .flatMap((l) => (l.getSource ? l.getSource().getFeatures() : [])).length;
    return n === 3;
  });
  const restored = await page.evaluate(() => {
    const group = document
      .querySelector('map-link[rel=features]')
      ._featuresLayer.getLayer();
    return group
      .getLayers()
      .getArray()
      .flatMap((l) => (l.getSource ? l.getSource().getFeatures() : [])).length;
  });
  expect(restored).toBe(3);
});

test('the layer is disabled when panned out of the extent bounds', async ({
  page
}) => {
  // Ported from MapML.js templatedFeatures.test.js "templated features disabled
  // when panned out of bounds": the cascade map-link.isVisible() (bounds miss)
  // -> map-extent._validateDisabled() -> map-layer._validateDisabled() must
  // reflect `disabled` on the layer AND disable its layer-control checkbox.
  await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const crs = window.M[viewer.projection];
    const p = crs.project({ lng: -140, lat: 45 });
    viewer.map.getView().setCenter([p.x, p.y]);
  });
  await page.waitForFunction(() =>
    document.querySelector('map-layer').hasAttribute('disabled')
  );
  const outOfBounds = await page.evaluate(() => {
    const layer = document.querySelector('map-layer');
    const extent = layer.querySelector('map-extent');
    const link = layer.querySelector('map-link[rel=features]');
    return {
      layerDisabled: layer.disabled,
      layerCheckboxDisabled: layer._layerControlCheckbox.disabled,
      extentDisabled: extent.disabled,
      linkVisible: link.isVisible()
    };
  });
  expect(outOfBounds.linkVisible).toBe(false);
  expect(outOfBounds.extentDisabled).toBe(true);
  expect(outOfBounds.layerDisabled).toBe(true);
  expect(outOfBounds.layerCheckboxDisabled).toBe(true);

  // Pan back over the extent — the whole cascade re-enables.
  await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const crs = window.M[viewer.projection];
    const p = crs.project({ lng: -75.2202344, lat: 45.505204 });
    viewer.map.getView().setCenter([p.x, p.y]);
  });
  await page.waitForFunction(
    () => !document.querySelector('map-layer').hasAttribute('disabled')
  );
  const backInBounds = await page.evaluate(() => {
    const layer = document.querySelector('map-layer');
    return {
      layerDisabled: layer.disabled,
      extentDisabled: layer.querySelector('map-extent').disabled
    };
  });
  expect(backInBounds.extentDisabled).toBe(false);
  expect(backInBounds.layerDisabled).toBe(false);
});

// Ported from MapML.js `isVisible.test('templatedFeatures.html', 3, 2)`.
isVisibleTests({
  layerSelector: 'map-layer',
  lat: 45.505204,
  lon: -75.2202344,
  zoomOk: 3,
  zoomIn: 12
});
