import { expect, test } from '@playwright/test';

/**
 * Phase 9 projection-negotiation slice. Adapted from MapML.js
 * `selectAlternateOrChangeProjection` (layer.js) and its
 * `us_pop_density.mapml` <-> `vector-tile-test.mapml` alternate pair.
 *
 * Path A: a `<map-layer src>` whose document declares a projection different
 * from the map's, and which advertises a `<map-link rel="alternate"
 * projection="{mapProjection}" href>`, swaps its `src` to that alternate
 * document so the layer's content matches the map projection. Asserts native
 * DOM/OpenLayers state (the swapped `src`, resolved projection, and label from
 * the alternate document's `<map-title>`).
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/alternate-projection.html', {
    waitUntil: 'load'
  });
  // Wait until the layer has settled on the OSMTILE alternate document. The
  // swap sets `src` before `_onAdd()` refetches, so gate on the grafted
  // content's projection too, not just the attribute.
  await page.waitForFunction(async () => {
    const layer = document.querySelector('map-layer');
    if (!layer?.whenReady) return false;
    try {
      await layer.whenReady();
    } catch {
      return false;
    }
    return (
      layer.getAttribute('src')?.endsWith('alternate-osmtile.mapml') &&
      layer.getProjection() === 'OSMTILE'
    );
  });
});

test('the layer swaps its src to the map-projection alternate', async ({
  page
}) => {
  const src = await page.evaluate(
    () => document.querySelector('map-layer').getAttribute('src')
  );
  expect(src).toMatch(/alternate-osmtile\.mapml$/);
});

test('the resolved projection matches the map', async ({ page }) => {
  const info = await page.evaluate(() => {
    const layer = document.querySelector('map-layer');
    return {
      layerProjection: layer.getProjection(),
      mapProjection: document.querySelector('mapml-viewer').projection
    };
  });
  expect(info.layerProjection).toEqual('OSMTILE');
  expect(info.mapProjection).toEqual('OSMTILE');
});

test('the label comes from the alternate document map-title', async ({
  page
}) => {
  const label = await page.evaluate(
    () => document.querySelector('map-layer').label
  );
  expect(label).toEqual('Alternate document (OSMTILE)');
});

test('the grafted alternate extent produces a tile layer in the group', async ({
  page
}) => {
  const hasTileLayer = await page.evaluate(() => {
    const layer = document.querySelector('map-layer');
    const group = layer.getLayerGroup();
    const walk = (grp) =>
      grp
        .getLayers()
        .getArray()
        .some((l) => (l.getLayers ? walk(l) : true));
    return walk(group);
  });
  expect(hasTileLayer).toBe(true);
});
