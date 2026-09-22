import { expect, test } from '@playwright/test';

/**
 * `<map-a>` nested INSIDE `<map-coordinates>`: a run of coordinates wrapped in
 * a `<map-a href>` is its own hyperlink (a "sub-ring"), independent of any link
 * on the whole geometry. Ported from MapML.js `test/e2e/core/featureLinks.*`
 * ("Sub Part Link Tests"), whose "Accessible Square" polygon closes with
 * `<map-a href=…>11 11</map-a>`.
 *
 * Upstream renders one focusable SVG `<path>` per sub-ring and gives the linked
 * ones `tabindex="0"` + `attachLinkHandler`. OpenLayers draws to a canvas, so
 * the OL analog is a sub-ring entry in the `FeatureIndex` (its own focus proxy,
 * `role="link"`) plus a geometric hit test in `FeatureInteraction`.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/map-a-subring.html', { waitUntil: 'load' });
  await page.waitForFunction(
    () =>
      document
        .querySelector('#subring-layer')
        ?._mapmlvectors?.getSource()
        .getFeatures().length === 2
  );
});

function subRingLinks(page, id) {
  return page.evaluate(
    (fid) =>
      (
        document.querySelector(`#${fid}`)._olFeature._spanOutline?.segments ??
        []
      )
        .filter((s) => s.link)
        .map((s) => ({ url: s.link.url, type: s.geometry.getType() })),
    id
  );
}

test('a map-a inside map-coordinates parses into a linked sub-ring', async ({
  page
}) => {
  // a single wrapped coordinate is a point sub-ring (upstream's closing corner)
  expect(await subRingLinks(page, 'square')).toEqual([
    { url: 'https://example.org/corner', type: 'Point' }
  ]);
  // a wrapped run of coordinates is a line sub-ring, alongside the feature's
  // own whole-geometry link
  expect(await subRingLinks(page, 'linked-square')).toEqual([
    { url: 'https://example.org/edge', type: 'LineString' }
  ]);
  const featureLink = await page.evaluate(
    () => document.querySelector('#linked-square')._olFeature._featureLink.url
  );
  expect(featureLink).toBe('https://example.org/whole');
});

test('each linked sub-ring is a focus stop exposed as a link', async ({
  page
}) => {
  // the whole-geometry link, plus one per linked sub-ring
  await expect(page.getByRole('link')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Corner link' })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Edge link' })).toHaveCount(1);
  // the unlinked feature stays a button, not a link
  await expect(
    page.getByRole('button', { name: 'Accessible Square' })
  ).toHaveCount(1);
});

test('Enter on a sub-ring focus proxy traverses that sub-ring link', async ({
  page
}) => {
  const opened = await page.evaluate(
    () =>
      new Promise((resolve) => {
        window.open = (url) => {
          resolve(url);
          return null;
        };
        const viewer = document.querySelector('mapml-viewer');
        const proxy = [
          ...viewer.renderRoot.querySelectorAll('.mapml-feature-focus-proxy')
        ].find((p) => p._segment?.link?.url === 'https://example.org/corner');
        proxy.focus();
        proxy.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
        );
      })
  );
  expect(opened).toBe('https://example.org/corner');
  // the feature's own popup is not opened by a sub-ring traversal
  const popupHidden = await page.evaluate(
    () =>
      document
        .querySelector('mapml-viewer')
        .renderRoot.querySelector('.mapml-popup').hidden
  );
  expect(popupHidden).toBe(true);
});

// Viewport pixel of a point on a feature: its west edge (the linked sub-ring)
// or a point well inside it.
function pixelIn(page, id, where) {
  return page.evaluate(
    ([fid, w]) => {
      const viewer = document.querySelector('mapml-viewer');
      const [minX, minY, maxX, maxY] = document
        .querySelector(`#${fid}`)
        ._olFeature.getGeometry()
        .getExtent();
      const x = w === 'west-edge' ? minX : minX + (maxX - minX) * 0.75;
      return viewer.map.getPixelFromCoordinate([x, (minY + maxY) / 2]);
    },
    [id, where]
  );
}

function previewText(page) {
  return page.evaluate(() => {
    const el = document
      .querySelector('mapml-viewer')
      .renderRoot.querySelector('.mapml-link-preview');
    return el.hidden ? null : el.querySelector('p').textContent;
  });
}

test('hovering a sub-ring previews its href, not the feature href', async ({
  page
}) => {
  const [ex, ey] = await pixelIn(page, 'linked-square', 'west-edge');
  await page.mouse.move(ex, ey);
  await expect.poll(() => previewText(page)).toBe('https://example.org/edge');

  // the rest of the same feature still previews the whole-geometry link
  const [wx, wy] = await pixelIn(page, 'linked-square', 'inside');
  await page.mouse.move(wx, wy);
  await expect.poll(() => previewText(page)).toBe('https://example.org/whole');
});

test('clicking a sub-ring traverses the sub-ring link', async ({ page }) => {
  const [ex, ey] = await pixelIn(page, 'linked-square', 'west-edge');
  const opened = await page.evaluate(
    ([x, y]) =>
      new Promise((resolve) => {
        window.open = (url) => {
          resolve(url);
          return null;
        };
        const viewer = document.querySelector('mapml-viewer');
        viewer._featureInteraction._onSingleClick({
          pixel: [x, y],
          originalEvent: new PointerEvent('click')
        });
      }),
    [ex, ey]
  );
  expect(opened).toBe('https://example.org/edge');
});
