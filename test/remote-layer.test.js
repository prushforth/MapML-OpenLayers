import { expect, test } from '@playwright/test';

/**
 * Phase 8 remote-content slice 1. Adapted from MapML.js
 * `test/e2e/elements/layer-/layer-dash-src.test.js` +
 * `test/e2e/core/mapFeature.test.js` ("Shadowroot tests of <map-layer> with
 * src attribute"), asserting native OpenLayers + DOM state: a
 * `<map-layer src>` fetches its MapML document, grafts the remote
 * `map-head`/`map-body` children into its shadow root, derives its label from
 * the remote `<map-title>`, and resolves its projection/bounds from the
 * grafted `<map-extent>`.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/remote-layer.html', { waitUntil: 'load' });
  // The remote layer is ready once its fetch/graft promise resolves.
  await page.waitForFunction(async () => {
    const layer = document.querySelector('map-layer[src]');
    if (!layer?.whenReady) return false;
    try {
      await layer.whenReady();
    } catch {
      return false;
    }
    return Boolean(layer.shadowRoot);
  });
});

test('remote content is grafted into the layer shadow root', async ({
  page
}) => {
  const state = await page.evaluate(() => {
    const layer = document.querySelector('map-layer[src]');
    return {
      hasShadow: layer.shadowRoot !== null,
      shadowChildren: layer.shadowRoot.querySelector('*') !== null,
      hasExtent: Boolean(layer.shadowRoot.querySelector('map-extent')),
      hasTitle: Boolean(layer.shadowRoot.querySelector('map-title')),
      lightDOMEmpty: layer.querySelector('*') === null
    };
  });
  expect(state.hasShadow).toBe(true);
  expect(state.shadowChildren).toBe(true);
  expect(state.hasExtent).toBe(true);
  expect(state.hasTitle).toBe(true);
  // Remote content is re-parented, not copied: nothing left in light DOM.
  expect(state.lightDOMEmpty).toBe(true);
});

test('the layer label is derived from the remote map-title', async ({
  page
}) => {
  const label = await page.evaluate(
    () => document.querySelector('map-layer[src]').label
  );
  expect(label).toEqual('Canada Base Map - Transportation (CBMT)');
});

test('the layer control shows the remote map-title', async ({ page }) => {
  const name = await page.evaluate(
    () =>
      document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.mapml-layer-item-name')?.textContent
  );
  expect(name).toEqual('Canada Base Map - Transportation (CBMT)');
});

test('projection and extent are derived from the grafted map-extent', async ({
  page
}) => {
  const info = await page.evaluate(() => {
    const layer = document.querySelector('map-layer[src]');
    return {
      projection: layer.getProjection(),
      extent: layer.extent
    };
  });
  expect(info.projection).toEqual('CBMTILE');
  expect(info.extent).not.toBeNull();
  expect(info.extent.projection).toEqual('CBMTILE');
  expect(info.extent.zoom).toEqual(
    expect.objectContaining({ minZoom: expect.any(Number) })
  );
});

test('the grafted extent produces a tile layer in the layer group', async ({
  page
}) => {
  const hasTileLayer = await page.evaluate(() => {
    const layer = document.querySelector('map-layer[src]');
    const group = layer.getLayerGroup();
    // Descend the nested ol/layer/Group tree looking for any rendered layer.
    const walk = (grp) =>
      grp
        .getLayers()
        .getArray()
        .some((l) => (l.getLayers ? walk(l) : true));
    return walk(group);
  });
  expect(hasTileLayer).toBe(true);
});
