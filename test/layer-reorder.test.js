import { expect, test } from '@playwright/test';

/**
 * Drag-to-reorder of `<map-layer>` rows in the layer control. Ported from
 * MapML.js test/e2e/core/drag.test.js ("Moving layer down/up one in control
 * overlay"), asserting the OpenLayers analog: after a drop the DOM order of the
 * `<map-layer>` elements, the OL layer-collection (Group) order that drives
 * rendering, and the layer-control fieldset order all stay in sync.
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

// Read the three order-bearing views (DOM, OL collection, layer control) as
// arrays of layer labels; they must be identical for the map to be consistent.
async function orders(page) {
  return page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const root = viewer.shadowRoot;
    const dom = [...viewer.querySelectorAll(':scope > map-layer')].map(
      (l) => l.label
    );
    const render = viewer.map
      .getLayers()
      .getArray()
      .map((g) => viewer.layers.find((l) => l._layerGroup === g)?.label)
      .filter(Boolean);
    const control = [
      ...root.querySelectorAll('.leaflet-control-layers-overlays > fieldset')
    ].map((f) => f.querySelector('.mapml-layer-item-name').textContent);
    return { dom, render, control };
  });
}

// Drag the layer-control row at `fromIndex` past its neighbour in `direction`,
// driving the ported mousedown/mousemove/mouseup handler with viewport
// coordinates computed in-page (avoids the DPR/port-forwarding flake that
// afflicts Playwright synthetic mouse coordinates in this environment).
async function dragRow(page, containerSelector, fromIndex, direction) {
  await page.evaluate(
    ({ containerSelector, fromIndex, direction }) => {
      const root = document.querySelector('mapml-viewer').shadowRoot;
      const controls = root.querySelector(containerSelector);
      const rows = controls.querySelectorAll(':scope > fieldset');
      const src = rows[fromIndex];
      const tgt = rows[direction === 'down' ? fromIndex + 1 : fromIndex - 1];
      const label = src.querySelector('span[class$="-item-name"]');
      const srcBox = src.getBoundingClientRect();
      const tgtBox = tgt.getBoundingClientRect();
      const x = srcBox.x + srcBox.width / 2;
      const startY = srcBox.y + srcBox.height / 2;
      // Land inside the neighbour row, far enough that |offset| exceeds the
      // row height (the handler's swap threshold).
      const endY =
        direction === 'down'
          ? tgtBox.y + tgtBox.height * 0.9
          : tgtBox.y + tgtBox.height * 0.1;
      const fire = (type, target, clientY) =>
        target.dispatchEvent(
          new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY
          })
        );
      fire('mousedown', label, startY);
      fire('mousemove', document.body, endY);
      fire('mouseup', document.body, endY);
    },
    { containerSelector, fromIndex, direction }
  );
}

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/layer-control.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(
      document
        .querySelector('mapml-viewer')
        ?.shadowRoot?.querySelector('.mapml-layer-control')
    )
  );
  // Expand the control so its rows are laid out and hit-testable (dispatch the
  // mouseenter the control listens for; avoids the hover-stability flake).
  await page.evaluate(() => {
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-layer-control')
      .dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
  });
});

test('DOM, rendering and control order start in sync', async ({ page }) => {
  const { dom, render, control } = await orders(page);
  expect(dom).toEqual(['Base', 'Overlay']);
  expect(render).toEqual(dom);
  expect(control).toEqual(dom);
});

test('dragging a layer down re-orders DOM, rendering and control together', async ({
  page
}) => {
  await dragRow(page, '.leaflet-control-layers-overlays', 0, 'down');

  const { dom, render, control } = await orders(page);
  expect(dom).toEqual(['Overlay', 'Base']);
  // All three representations follow the DOM (the single source of truth).
  expect(render).toEqual(dom);
  expect(control).toEqual(dom);
});

test('dragging a layer back up restores the original order', async ({
  page
}) => {
  await dragRow(page, '.leaflet-control-layers-overlays', 0, 'down');
  expect((await orders(page)).dom).toEqual(['Overlay', 'Base']);

  await dragRow(page, '.leaflet-control-layers-overlays', 1, 'up');
  const { dom, render, control } = await orders(page);
  expect(dom).toEqual(['Base', 'Overlay']);
  expect(render).toEqual(dom);
  expect(control).toEqual(dom);
});

test('a reordered layer keeps its checked state and group', async ({
  page
}) => {
  await dragRow(page, '.leaflet-control-layers-overlays', 0, 'down');
  // The moved layer's OL group survives the DOM relocation (data-moving guard),
  // so it is still checked and still rendered.
  const state = await page.evaluate(() => {
    const base = [
      ...document.querySelectorAll('mapml-viewer > map-layer')
    ].find((l) => l.label === 'Base');
    return {
      checked: base.hasAttribute('checked'),
      hasGroup: Boolean(base._layerGroup),
      inCollection: document
        .querySelector('mapml-viewer')
        .map.getLayers()
        .getArray()
        .includes(base._layerGroup)
    };
  });
  expect(state).toEqual({ checked: true, hasGroup: true, inCollection: true });
});
