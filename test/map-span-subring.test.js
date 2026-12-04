import { expect, test } from '@playwright/test';

/**
 * A `<map-span>` (no `<map-a>`) nested INSIDE `<map-coordinates>`, carrying its
 * own inline `style`, `tabindex` and `aria-label`.
 *
 * VALIDATES THE STYLED OFFICE DOOR SEGMENT of the linking experiment:
 * `experiments/linking/features/sportsplex.mapml`, feature
 * `sportsplex-rooms.53` ("Executive"), whose first `<map-polygon>` marks the
 * doorway with
 * `<map-span class="door" tabindex="0" aria-label="door"
 *   style="stroke: yellow; stroke-width: 4px">`.
 * That run must stroke yellow and be its own focus stop even though the
 * document has NO `<map-style>`/`rel=stylesheet` at all.
 *
 * MapML.js copies every attribute of the sub-part (except `id`/`class`) onto
 * the SVG `<path>` it renders for that run (path.js `_coordinateToArrays` ->
 * featureRenderer `_createPath`), so an inline `style` just cascades, and
 * geometry.js `updateInteraction` adds any sub-part with a `tabindex` to the
 * feature index. OpenLayers draws to a canvas, so the OL analogs are the
 * per-run style probe (resolveStyle.js) and a `FeatureIndex` focus proxy.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/map-span-subring.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(
    () =>
      document
        .querySelector('#subring-layer')
        ?._mapmlvectors?.getSource()
        .getFeatures().length === 2
  );
});

function featureStyles(page, id) {
  return page.evaluate((fid) => {
    const style = document.querySelector(`#${fid}`)._olFeature.getStyle();
    if (!style) return null;
    return (Array.isArray(style) ? style : [style]).map((s) => ({
      geometry: s.getGeometry()?.getType() ?? null,
      stroke: s.getStroke()
        ? { color: s.getStroke().getColor(), width: s.getStroke().getWidth() }
        : null,
      fill: s.getFill()?.getColor() ?? null
    }));
  }, id);
}

test("a map-span sub-ring's inline style strokes that run", async ({
  page
}) => {
  const styles = await featureStyles(page, 'door-room');
  expect(styles).not.toBeNull();
  const doorStyle = styles.filter((s) => s.geometry === 'LineString');
  expect(doorStyle).toEqual([
    { geometry: 'LineString', stroke: { color: 'rgb(255, 255, 0)', width: 4 }, fill: null }
  ]);
});

test('the rest of the boundary keeps the default feature style', async ({
  page
}) => {
  const styles = await featureStyles(page, 'door-room');
  // the whole-ring fill, then the stitched non-span runs' stroke
  expect(styles.filter((s) => s.fill)).toEqual([
    { geometry: null, stroke: null, fill: 'rgba(51, 136, 255, 0.2)' }
  ]);
  expect(styles.filter((s) => s.geometry === 'MultiLineString')).toEqual([
    {
      geometry: 'MultiLineString',
      stroke: { color: 'rgb(51, 136, 255)', width: 3 },
      fill: null
    }
  ]);
});

test('a map-span with tabindex is a focus stop named by its aria-label', async ({
  page
}) => {
  // not a <map-a>, so it stays a button — a focus stop, not a link
  await expect(page.getByRole('button', { name: 'door' })).toHaveCount(1);
  await expect(page.getByRole('link')).toHaveCount(0);
});

test('a plain map-span is neither restyled nor a focus stop', async ({
  page
}) => {
  // no inline style anywhere on the feature: the layer DEFAULT_STYLE still
  // applies (no per-feature style resolution), exactly as before this slice
  expect(await featureStyles(page, 'plain-room')).toBeNull();
  // (and, with neither <map-properties> nor a link, the feature isn't a stop
  // either: MapML.js geometry.js `updateInteraction`)
  await expect(page.getByRole('button', { name: 'Plain' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'edge' })).toHaveCount(0);
});
