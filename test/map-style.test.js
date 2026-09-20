import { expect, test } from '@playwright/test';

/**
 * Phase 9 styles slice. Verifies inline `<map-style>` feature styling.
 *
 * OpenLayers renders features to a canvas (no per-feature DOM for CSS to
 * select), so author CSS is resolved via hidden per-feature "probe" elements
 * and mapped onto each `ol/Feature`'s style (see MapFeatureLayer/resolveStyle).
 * Ported from MapML.js test/e2e/elements/map-style/map-style.{html,test.js},
 * asserting the resolved native OpenLayers style rather than an SVG path.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/map-style.html', { waitUntil: 'load' });
  await page.waitForFunction(() => {
    const layer = document.querySelector('#styled-layer');
    return layer?._mapmlvectors?.getSource().getFeatures().length === 6;
  });
});

// Read an ol/Feature's resolved stroke colour (rgba string) by feature id.
// For point features the stroke lives on the CircleStyle image.
async function strokeColor(page, id) {
  return page.evaluate((fid) => {
    const layer = document.querySelector('#styled-layer');
    const feat = layer._mapmlvectors
      .getSource()
      .getFeatures()
      .find((f) => f._featureEl.id === fid);
    const style = feat.getStyle();
    const stroke =
      (style.getStroke && style.getStroke()) ||
      (style.getImage && style.getImage()?.getStroke());
    return stroke ? stroke.getColor() : null;
  }, id);
}

test('map-style is a defined custom element', async ({ page }) => {
  const defined = await page.evaluate(() =>
    Boolean(customElements.get('map-style'))
  );
  expect(defined).toBe(true);
});

test('the generated <style> mirrors the map-style textContent', async ({
  page
}) => {
  const match = await page.evaluate(() => {
    const s = document.querySelector('map-style');
    return s.styleElement && s.styleElement.textContent === s.textContent;
  });
  expect(match).toBe(true);
});

test('a classed feature picks up the authored CSS colour', async ({ page }) => {
  // .poly { stroke: black } -> resolved stroke rgb(0, 0, 0).
  expect(await strokeColor(page, 'poly')).toBe('rgb(0, 0, 0)');
});

test('an unclassed feature keeps the default style', async ({ page }) => {
  // No matching selector -> default #3388ff stroke.
  expect(await strokeColor(page, 'plain')).toBe('rgb(51, 136, 255)');
});

test('a class on the geometry child element styles the feature', async ({
  page
}) => {
  // <map-polygon class="childpoly"> — the anchor geojson2mapml's
  // geometryFunction targets — must be honoured, not just <map-feature class>.
  expect(await strokeColor(page, 'childpoly')).toBe('rgb(10, 20, 30)');
});

test('a <map-multipolygon> hoists its child <map-polygon> class', async ({
  page
}) => {
  // class lives on the child polygons, not the wrapper or <map-feature>.
  expect(await strokeColor(page, 'mpoly')).toBe('rgb(1, 2, 3)');
});

// The next two assert the SHAPE of the hidden probe DOM, which must stay
// isomorphic to the SVG MapML.js renders — author CSS (e.g. MapML.js
// test/e2e/data/tiles/vector-tile.css) is written against that shape.
test('a g[data-fid] selector styles the feature', async ({ page }) => {
  // Requires the per-feature `<g data-fid="{id}">` wrapper around the probe.
  expect(await strokeColor(page, 'fid-poly')).toBe('rgb(4, 5, 6)');
});

test('a point is selectable as a path', async ({ page }) => {
  // Leaflet draws circle markers as a <path> with an arc `d`, so upstream CSS
  // uses `path` selectors for points too; a <circle> probe would not match.
  expect(await strokeColor(page, 'fid-point')).toBe('rgb(7, 8, 9)');
});

test('editing the map-style textContent restyles the feature', async ({
  page
}) => {
  await page.evaluate(() => {
    document.querySelector('map-style').textContent =
      '.poly {stroke: red; fill: red}';
  });
  await expect
    .poll(() => strokeColor(page, 'poly'))
    .toBe('rgb(255, 0, 0)');
});
