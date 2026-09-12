import { expect, test } from '@playwright/test';

/**
 * Drag-to-reorder of `<map-extent>` sub-layer rows within a layer. Ported from
 * MapML.js test/e2e/layers/multipleExtents.test.js ("Move extent down in the
 * layer control / up in the zIndex"), asserting the OpenLayers analog: after a
 * drop the DOM order of the `<map-extent>` elements, the parent layer Group's
 * child-collection order (which drives rendering), and the sub-layer fieldset
 * order in the control all stay in sync.
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

async function orders(page) {
  return page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const root = viewer.shadowRoot;
    const layerEl = viewer.querySelector(':scope > map-layer');
    const extents = [...layerEl.querySelectorAll(':scope > map-extent')];
    const dom = extents.map((e) => e.label);
    const render = layerEl._layerGroup
      .getLayers()
      .getArray()
      .map((g) => extents.find((e) => e._extentGroup === g)?.label)
      .filter(Boolean);
    const control = [
      ...root.querySelectorAll('.mapml-layer-grouped-extents > fieldset')
    ].map((f) => f.querySelector('.mapml-extent-item-name').textContent);
    return { dom, render, control };
  });
}

async function dragRow(page, fromIndex, direction) {
  await page.evaluate(
    ({ fromIndex, direction }) => {
      const root = document.querySelector('mapml-viewer').shadowRoot;
      const controls = root.querySelector('.mapml-layer-grouped-extents');
      const rows = controls.querySelectorAll(':scope > fieldset');
      const src = rows[fromIndex];
      const tgt = rows[direction === 'down' ? fromIndex + 1 : fromIndex - 1];
      const label = src.querySelector('span.mapml-extent-item-name');
      const srcBox = src.getBoundingClientRect();
      const tgtBox = tgt.getBoundingClientRect();
      const x = srcBox.x + srcBox.width / 2;
      const startY = srcBox.y + srcBox.height / 2;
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
    { fromIndex, direction }
  );
}

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/extent-reorder.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(
      document
        .querySelector('mapml-viewer')
        ?.shadowRoot?.querySelector('.mapml-layer-grouped-extents > fieldset')
    )
  );
  // Expand the control and open the layer's settings panel so the sub-layer
  // (extent) rows are laid out and hit-testable.
  await page.evaluate(() => {
    const root = document.querySelector('mapml-viewer').shadowRoot;
    root
      .querySelector('.mapml-layer-control')
      .dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    root.querySelector('.mapml-layer-item-settings-control').click();
  });
});

test('DOM, rendering and control order start in sync', async ({ page }) => {
  const { dom, render, control } = await orders(page);
  expect(dom).toEqual(['First Extent', 'Second Extent']);
  expect(render).toEqual(dom);
  expect(control).toEqual(dom);
});

test('dragging a sub-layer down re-orders DOM, rendering and control together', async ({
  page
}) => {
  await dragRow(page, 0, 'down');

  const { dom, render, control } = await orders(page);
  expect(dom).toEqual(['Second Extent', 'First Extent']);
  expect(render).toEqual(dom);
  expect(control).toEqual(dom);
});

test('dragging a sub-layer back up restores the original order', async ({
  page
}) => {
  await dragRow(page, 0, 'down');
  expect((await orders(page)).dom).toEqual(['Second Extent', 'First Extent']);

  await dragRow(page, 1, 'up');
  const { dom, render, control } = await orders(page);
  expect(dom).toEqual(['First Extent', 'Second Extent']);
  expect(render).toEqual(dom);
  expect(control).toEqual(dom);
});

test('reordering the <map-extent> elements in the DOM re-renders in order', async ({
  page
}) => {
  // Move the first extent after the second directly in the DOM (as an author
  // or devtools would), which fires the extent's disconnect/connect: the group
  // is re-inserted at its new DOM-order slot. Render + control must follow.
  await page.evaluate(() => {
    const layer = document.querySelector('mapml-viewer > map-layer');
    const extents = layer.querySelectorAll(':scope > map-extent');
    layer.append(extents[0]);
  });
  await page.waitForFunction(
    () =>
      document
        .querySelector('mapml-viewer > map-layer')
        .querySelectorAll(':scope > map-extent')[0]
        .getAttribute('label') === 'Second Extent'
  );
  const { dom, render, control } = await orders(page);
  expect(dom).toEqual(['Second Extent', 'First Extent']);
  expect(render).toEqual(dom);
  expect(control).toEqual(dom);
});
