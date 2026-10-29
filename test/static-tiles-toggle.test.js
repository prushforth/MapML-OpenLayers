import { expect, test } from '@playwright/test';

/**
 * Regression test ported from MapML.js commit 4540148, "Fixes to support
 * inline 'static' <map-tile> rendering".
 *
 * A <map-layer> whose <map-tile> children are generated — as a script
 * rendering tiles for the current view does — may have them replaced
 * wholesale while the layer is switched off. Upstream (Leaflet) used to leave
 * the discarded tiles attached to the map, so checking the layer again drew
 * them alongside the current ones: two generations of content at once, plus a
 * doubled copy of the current generation.
 *
 * The OL port does not share the Leaflet defect — each run's MapTileLayer is
 * removed from the owning ol/layer/Group by the same closure that added it
 * (`_removeFromParent` in map-tile.js) — but the behaviour it guarantees is
 * identical, so the contract is pinned here too.
 *
 * Rather than counting <img> elements (OL renders tiles into a canvas, so
 * there are none), the fixture paints solid-colour tiles and the test samples
 * the rendered map: the fixture is GREEN, the replacement is RED, and no green
 * may survive the toggle.
 */

// 1x1 solid PNGs, scaled across each tile by the renderer.
const RED_TILE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4w8AAAAKYAN3rxP+VAAAAAElFTkSuQmCC';

/** Count painted green / red pixels in the map's rendered canvases. */
async function paintedColours(page) {
  return page.evaluate(() => {
    const canvases = [
      ...document.querySelector('mapml-viewer').shadowRoot.querySelectorAll('canvas')
    ];
    let green = 0;
    let red = 0;
    for (const canvas of canvases) {
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      // Sample sparsely; we only need presence/absence, not exact coverage.
      for (let i = 0; i < data.length; i += 4 * 97) {
        if (data[i + 3] < 10) continue;
        if (data[i + 1] > 120 && data[i] < 100) green++;
        if (data[i] > 120 && data[i + 1] < 100) red++;
      }
    }
    return { green, red };
  });
}

/** How many of the layer group's sub-layers are <map-tile> runs. */
async function tileRunCount(page) {
  return page.evaluate(
    () =>
      document
        .querySelector('#tiles')
        ._layerGroup.getLayers()
        .getArray()
        .filter((l) => l._mapTiles).length
  );
}

test('tile content replaced while a layer is unchecked is not restored when it is checked again', async ({
  page
}) => {
  await page.goto('/test/fixtures/static-tiles-toggle.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(
    () => document.querySelector('#tiles')?._layerGroup?.getLayers().getLength() >= 1
  );
  await page.waitForTimeout(1000);

  // the fixture starts out painting green tiles
  expect((await paintedColours(page)).green).toBeGreaterThan(0);
  expect(await tileRunCount(page)).toBe(1);

  await page.evaluate(() =>
    document.querySelector('#tiles').removeAttribute('checked')
  );
  await page.waitForTimeout(500);
  expect(await paintedColours(page)).toEqual({ green: 0, red: 0 });

  // While the layer is hidden, replace every tile with a new set drawn from a
  // different image, the way a generator regenerates content for a view that
  // changed while the layer was switched off.
  await page.evaluate((src) => {
    const layer = document.querySelector('#tiles');
    layer.querySelectorAll('map-tile').forEach((tile) => tile.remove());
    for (const [col, row] of [
      [2, 2],
      [3, 2],
      [2, 3],
      [3, 3]
    ]) {
      const tile = document.createElement('map-tile');
      tile.setAttribute('zoom', '3');
      tile.setAttribute('col', String(col));
      tile.setAttribute('row', String(row));
      tile.setAttribute('src', src);
      layer.appendChild(tile);
    }
  }, RED_TILE);
  await page.waitForTimeout(800);
  // nothing is painted while the layer is unchecked
  expect(await paintedColours(page)).toEqual({ green: 0, red: 0 });

  await page.evaluate(() =>
    document.querySelector('#tiles').setAttribute('checked', '')
  );
  await page.waitForTimeout(1500);

  // only the tiles that are still in the DOM may be painted
  const afterToggle = await paintedColours(page);
  expect(afterToggle.green).toBe(0);
  expect(afterToggle.red).toBeGreaterThan(0);
  // and the discarded run must not have been left behind in the layer group
  expect(await tileRunCount(page)).toBe(1);
});
