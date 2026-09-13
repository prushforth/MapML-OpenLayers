import { expect, test } from '@playwright/test';

/**
 * `<map-layer media>` — a media-gated layer is rendered and present in the
 * layer control only while its viewer `matchMedia(query)` matches; otherwise
 * it is removed from the map, dropped from the layer control, and marked
 * `disabled`. Re-evaluated on the matcher's `change` event and when the
 * attribute is added/removed.
 *
 * Ported from MapML.js test/e2e/elements/map-layer/map-layer-media.{html,test.js},
 * asserting the native `disabled` attribute and layer-control membership.
 *
 * Fixture: test/fixtures/map-layer-media.html.
 */

// 1×1 transparent PNG so the remote layer's tile requests never hit the network.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/map-layer-media.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
  await page.evaluate(() =>
    document.querySelector('mapml-viewer').whenLayersReady()
  );
});

const layer = (page, testid) => page.getByTestId(testid);

async function setMedia(page, testid, value) {
  await page.evaluate(
    ({ tid, v }) => {
      document.querySelector(`map-layer[data-testid="${tid}"]`).media = v;
    },
    { tid: testid, v: value }
  );
}

// Whether the layer currently has a fieldset in the layer control.
function inLayerControl(page, testid) {
  return page.evaluate((tid) => {
    const v = document.querySelector('mapml-viewer');
    const layerEl = v.querySelector(`map-layer[data-testid="${tid}"]`);
    const control = v._layerControl?._container;
    if (!control || !layerEl) return false;
    return Array.from(control.querySelectorAll('fieldset')).some(
      (fs) => fs._layerControlElement === layerEl
    );
  }, testid);
}

test('a layer with a matching media query is enabled on load', async ({
  page
}) => {
  await expect(layer(page, 'initial-mq')).not.toHaveAttribute('disabled', '');
  expect(await inLayerControl(page, 'initial-mq')).toBe(true);
});

test('setting a non-matching media query disables the layer and removes it from the control', async ({
  page
}) => {
  await expect(layer(page, 'no-initial-mq')).not.toHaveAttribute(
    'disabled',
    ''
  );
  expect(await inLayerControl(page, 'no-initial-mq')).toBe(true);
  // At zoom 2, `(map-zoom: 9)` does not match.
  await setMedia(page, 'no-initial-mq', '(map-zoom: 9)');
  await expect(layer(page, 'no-initial-mq')).toHaveAttribute('disabled', '');
  await expect.poll(() => inLayerControl(page, 'no-initial-mq')).toBe(false);
});

test('removing the media attribute re-enables the layer and restores it to the control', async ({
  page
}) => {
  await setMedia(page, 'no-initial-mq', '(map-zoom: 9)');
  await expect(layer(page, 'no-initial-mq')).toHaveAttribute('disabled', '');
  await page.evaluate(() =>
    document
      .querySelector('map-layer[data-testid="no-initial-mq"]')
      .removeAttribute('media')
  );
  await expect(layer(page, 'no-initial-mq')).not.toHaveAttribute(
    'disabled',
    ''
  );
  await expect.poll(() => inLayerControl(page, 'no-initial-mq')).toBe(true);
});

test('an empty media query is the same as no media query', async ({ page }) => {
  await setMedia(page, 'no-initial-mq', ' ');
  await expect(layer(page, 'no-initial-mq')).not.toHaveAttribute(
    'disabled',
    ''
  );
});

test('an invalid media query is treated as non-matching', async ({ page }) => {
  await setMedia(page, 'no-initial-mq', '(foo ');
  await expect(layer(page, 'no-initial-mq')).toHaveAttribute('disabled', '', {
    timeout: 2000
  });
});

test('a remote (src) media-gated layer loads without a console error', async ({
  page
}) => {
  // Regression: evaluating the matchMedia query at connect reads viewer.extent,
  // which iterates layers and calls _calculateBounds on the remote layer whose
  // shadow root is not yet attached. Guard must avoid the null dereference.
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
  await page.evaluate(() =>
    document.querySelector('mapml-viewer').whenLayersReady()
  );
  expect(errors).toEqual([]);
  // At zoom 2 its `(map-zoom: 2)` query matches, so it is enabled.
  await expect(layer(page, 'remote-mq')).not.toHaveAttribute('disabled', '');
});

// The order of present <map-layer> groups in the map's layer collection, by
// data-testid. OL breaks zIndex ties by collection order, so this drives the
// cross-layer render z-order.
function collectionLayerOrder(page) {
  return page.evaluate(() => {
    const v = document.querySelector('mapml-viewer');
    const byGroup = new Map();
    v.layers.forEach((l) => byGroup.set(l._layerGroup, l.dataset.testid));
    return v.map
      .getLayers()
      .getArray()
      .map((g) => byGroup.get(g))
      .filter(Boolean);
  });
}

test('re-adding a media-toggled layer restores its DOM-order z-position', async ({
  page
}) => {
  // On load all layers render in DOM order.
  expect(await collectionLayerOrder(page)).toEqual([
    'initial-mq',
    'no-initial-mq',
    'remote-mq',
    'extent-mq'
  ]);
  // Toggle the FIRST layer off (media stops matching → group removed) …
  await setMedia(page, 'initial-mq', '(map-zoom: 9)');
  await expect(layer(page, 'initial-mq')).toHaveAttribute('disabled', '');
  await expect
    .poll(() => collectionLayerOrder(page))
    .toEqual(['no-initial-mq', 'remote-mq', 'extent-mq']);
  // … then back on. It must return to its DOM slot (index 0), not append last.
  await setMedia(page, 'initial-mq', '(map-zoom: 2)');
  await expect(layer(page, 'initial-mq')).not.toHaveAttribute('disabled', '');
  await expect
    .poll(() => collectionLayerOrder(page))
    .toEqual(['initial-mq', 'no-initial-mq', 'remote-mq', 'extent-mq']);
});

// The rendered content of a media-gated layer: whether its group is on the map
// and how many sublayers (extent groups / feature layers) it still holds.
function renderedContent(page, testid) {
  return page.evaluate((tid) => {
    const v = document.querySelector('mapml-viewer');
    const layerEl = v.querySelector(`map-layer[data-testid="${tid}"]`);
    const group = layerEl._layerGroup;
    const extent = layerEl.querySelector('map-extent');
    return {
      groupOnMap: Boolean(group) && v.map.getLayers().getArray().includes(group),
      sublayers: group ? group.getLayers().getLength() : 0,
      extentInGroup: Boolean(
        extent?._extentGroup &&
          group?.getLayers().getArray().includes(extent._extentGroup)
      ),
      extentSublayers: extent?._extentGroup
        ? extent._extentGroup.getLayers().getLength()
        : 0
    };
  }, testid);
}

test('a media-gated layer renders its <map-extent> content', async ({
  page
}) => {
  // Regression: a <map-extent> pulls its parent layer's OL group into
  // existence before the layer's media registration runs, so the layer's
  // remove/add cycle used to orphan the extent — the layer stayed enabled and
  // in the control, but drew nothing.
  expect(await renderedContent(page, 'extent-mq')).toEqual({
    groupOnMap: true,
    sublayers: 1,
    extentInGroup: true,
    extentSublayers: 1
  });
});

test('a media toggle preserves a layer\u2019s rendered content', async ({
  page
}) => {
  await setMedia(page, 'extent-mq', '(map-zoom: 9)');
  await expect(layer(page, 'extent-mq')).toHaveAttribute('disabled', '');
  await expect
    .poll(() => renderedContent(page, 'extent-mq'))
    .toMatchObject({ groupOnMap: false });
  await setMedia(page, 'extent-mq', '(map-zoom: 2)');
  await expect(layer(page, 'extent-mq')).not.toHaveAttribute('disabled', '');
  await expect.poll(() => renderedContent(page, 'extent-mq')).toEqual({
    groupOnMap: true,
    sublayers: 1,
    extentInGroup: true,
    extentSublayers: 1
  });
  // Inline <map-feature> content survives the same cycle.
  await setMedia(page, 'initial-mq', '(map-zoom: 9)');
  await expect(layer(page, 'initial-mq')).toHaveAttribute('disabled', '');
  await setMedia(page, 'initial-mq', '(map-zoom: 2)');
  await expect(layer(page, 'initial-mq')).not.toHaveAttribute('disabled', '');
  await expect
    .poll(() => renderedContent(page, 'initial-mq'))
    .toMatchObject({ groupOnMap: true, sublayers: 1 });
});
