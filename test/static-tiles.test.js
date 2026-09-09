import { expect, test } from '@playwright/test';

/**
 * Phase 11 `<map-tile>` — static inline content directly under `<map-layer>`.
 * A single layer may interleave `<map-tile>`, `<map-feature>` and `<map-extent>`
 * runs in any order; each contiguous run becomes one sub-layer of the layer's
 * `ol/layer/Group`, z-ordered by document position (calculatePosition), so tiles
 * and features render in author order. This is the OL port's own case (MapML.js
 * does not yet render inline `<map-tile>` under `<map-layer>`); it proves the
 * position-keyed registry interleaves tile runs with feature/extent runs.
 *
 * Fixture order: tile,tile | feature,feature | extent | tile
 *                position 1 | position 2      | pos 3  | pos 4
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/static-tiles.html', { waitUntil: 'load' });
  // Ready once the layer's group holds all four runs' sub-layers.
  await page.waitForFunction(() => {
    const layer = document.querySelector('#mix');
    return layer?._layerGroup?.getLayers().getLength() === 4;
  });
});

test('each run becomes one sub-layer, z-ordered by document position', async ({
  page
}) => {
  const layers = await page.evaluate(() => {
    const layer = document.querySelector('#mix');
    return layer._layerGroup
      .getLayers()
      .getArray()
      .map((l) => ({
        // MapTileLayer duck-types via _mapTiles; MapFeatureLayer via _features;
        // a <map-extent> contributes an ol/layer/Group (getLayers, no _mapTiles).
        kind: l._mapTiles
          ? 'tile'
          : l._features
            ? 'feature'
            : l.getLayers
              ? 'extent'
              : 'other',
        zIndex: l.getZIndex(),
        tileCount: l._mapTiles ? l._mapTiles.length : undefined,
        featureCount: l._features ? l._features.length : undefined
      }))
      .sort((a, b) => a.zIndex - b.zIndex);
  });
  expect(layers).toHaveLength(4);
  // position 1: first <map-tile> run (2 tiles)
  expect(layers[0].kind).toBe('tile');
  expect(layers[0].zIndex).toBe(1);
  expect(layers[0].tileCount).toBe(2);
  // position 2: <map-feature> run (2 features)
  expect(layers[1].kind).toBe('feature');
  expect(layers[1].zIndex).toBe(2);
  expect(layers[1].featureCount).toBe(2);
  // position 3: <map-extent> (templated tile group)
  expect(layers[2].kind).toBe('extent');
  expect(layers[2].zIndex).toBe(3);
  // position 4: trailing <map-tile> run (1 tile)
  expect(layers[3].kind).toBe('tile');
  expect(layers[3].zIndex).toBe(4);
  expect(layers[3].tileCount).toBe(1);
});

test('the layer registry has one entry per <map-tile> run position', async ({
  page
}) => {
  const positions = await page.evaluate(() => {
    const layer = document.querySelector('#mix');
    return [...layer._layerRegistry.keys()].sort((a, b) => a - b);
  });
  // Only <map-tile> runs use the layer's registry (positions 1 and 4); the
  // feature run stays on the single _mapmlvectors and the extent on its group.
  expect(positions).toEqual([1, 4]);
});

test('each tile layer resolves its cells to the map-tile src', async ({
  page
}) => {
  const resolved = await page.evaluate(() => {
    const layer = document.querySelector('#mix');
    const tileLayers = layer._layerGroup
      .getLayers()
      .getArray()
      .filter((l) => l._mapTiles)
      .sort((a, b) => a.getZIndex() - b.getZIndex());
    const run1 = tileLayers[0].getSource().getTileUrlFunction();
    const run2 = tileLayers[1].getSource().getTileUrlFunction();
    return {
      run1Col2: typeof run1([3, 2, 2]) === 'string',
      run1Col3: typeof run1([3, 3, 2]) === 'string',
      run1Absent: run1([3, 9, 9]),
      run2Present: typeof run2([3, 2, 3]) === 'string',
      run2Absent: run2([3, 2, 2])
    };
  });
  expect(resolved.run1Col2).toBe(true);
  expect(resolved.run1Col3).toBe(true);
  expect(resolved.run1Absent).toBeFalsy();
  expect(resolved.run2Present).toBe(true);
  // The trailing run only covers col2/row3 — run1's cell is not in run2.
  expect(resolved.run2Absent).toBeFalsy();
});

test('the layer bounds union includes the static tile extents', async ({
  page
}) => {
  const hasBounds = await page.evaluate(() => {
    const layer = document.querySelector('#mix');
    layer._calculateBounds();
    return Boolean(layer.bounds && layer.zoomBounds);
  });
  expect(hasBounds).toBe(true);
});
