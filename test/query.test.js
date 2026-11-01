import { expect, test } from '@playwright/test';

/**
 * Phase 7 query slice. Adapted from MapML.js `test/e2e/layers/queryLink.test.js`
 * (same CBMTILE queryable-extent scenario) but asserting native OpenLayers +
 * DOM state instead of Leaflet internals: the map-level `QueryHandler` fetches
 * the top queryable layer's `<map-link rel=query>` response on a map click,
 * renders the returned `<map-feature>`s into the link's shadow root + a query
 * `MapFeatureLayer`, and shows a paginated, sandboxed popup.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/query-link.html', { waitUntil: 'load' });
  // The query link is ready once it has a shadow root + parsed template vars.
  await page.waitForFunction(() => {
    const viewer = document.querySelector('mapml-viewer');
    const link = document.querySelector('map-link[rel=query]');
    return Boolean(viewer?.map && link?.shadowRoot && link._templateVars);
  });
});

// Dispatch a real `singleclick` at the map centre, exercising the QueryHandler
// binding. Synthetic mouse coordinates are unreliable in this environment, so
// drive OpenLayers' event system directly with a MapBrowserEvent-like object.
async function clickCentre(page) {
  await page.evaluate(() => {
    const map = document.querySelector('mapml-viewer').map;
    const coordinate = map.getView().getCenter();
    const pixel = map.getPixelFromCoordinate(coordinate);
    map.dispatchEvent({
      type: 'singleclick',
      coordinate,
      pixel,
      originalEvent: new MouseEvent('click')
    });
  });
}

function popupState(page) {
  return page.evaluate(() => {
    const root = document.querySelector('mapml-viewer').shadowRoot;
    const el = root.querySelector('.mapml-popup');
    const iframe = el.querySelector('.mapml-popup-content iframe');
    return {
      hidden: el.hidden,
      srcdoc: iframe?.getAttribute('srcdoc') ?? '',
      count: el.querySelector('.mapml-feature-count')?.textContent ?? '',
      hasIframe: Boolean(iframe)
    };
  });
}

function navButton(page, title) {
  return page.evaluate((t) => {
    const btns = document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelectorAll('.mapml-focus-buttons button');
    for (const b of btns) {
      if (b.title === t) b.click();
    }
  }, title);
}

test('a query within bounds opens a popup with the response content', async ({
  page
}) => {
  await clickCentre(page);
  await expect.poll(async () => (await popupState(page)).hidden).toBe(false);
  const state = await popupState(page);
  expect(state.hasIframe).toBe(true);
  expect(state.srcdoc).toContain('Alabama');
  expect(state.count).toBe('1/2');
});

test('the queried feature + metas land in the link shadow root', async ({
  page
}) => {
  await clickCentre(page);
  await expect.poll(async () => (await popupState(page)).hidden).toBe(false);
  const shadow = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=query]');
    return {
      children: link.shadowRoot.children.length,
      hasFeature: Boolean(link.shadowRoot.querySelector('map-feature')),
      properties: link.shadowRoot
        .querySelector('map-properties')
        ?.textContent.trim()
    };
  });
  // 1 map-feature + 3 map-meta (cs, zoom, projection)
  expect(shadow.children).toBe(4);
  expect(shadow.hasFeature).toBe(true);
  expect(shadow.properties).toBe('Alabama');
});

test('the queried feature renders on a query vector layer', async ({
  page
}) => {
  await clickCentre(page);
  await expect.poll(async () => (await popupState(page)).hidden).toBe(false);
  const count = await page.evaluate(
    () =>
      document
        .querySelector('mapml-viewer')
        ._queryHandler._queryLayer.getSource()
        .getFeatures().length
  );
  expect(count).toBe(1);
});

test('Next / Previous paginate through the queried features', async ({
  page
}) => {
  const locale = await page.evaluate(() => ({
    next: document.querySelector('mapml-viewer').locale.kbdNextFeature,
    prev: document.querySelector('mapml-viewer').locale.kbdPrevFeature
  }));
  await clickCentre(page);
  await expect.poll(async () => (await popupState(page)).hidden).toBe(false);
  expect((await popupState(page)).srcdoc).toContain('Alabama');

  await navButton(page, locale.next);
  await expect
    .poll(async () => (await popupState(page)).srcdoc)
    .toContain('Arizona');
  expect((await popupState(page)).count).toBe('2/2');

  await navButton(page, locale.prev);
  await expect
    .poll(async () => (await popupState(page)).srcdoc)
    .toContain('Alabama');
  expect((await popupState(page)).count).toBe('1/2');
});

test('closing the popup clears the query layer and shadow root', async ({
  page
}) => {
  await clickCentre(page);
  await expect.poll(async () => (await popupState(page)).hidden).toBe(false);
  await page.evaluate(() =>
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-popup-close-button')
      .click()
  );
  expect((await popupState(page)).hidden).toBe(true);
  const cleared = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const link = document.querySelector('map-link[rel=query]');
    return {
      features: viewer._queryHandler._queryLayer.getSource().getFeatures()
        .length,
      shadowChildren: link.shadowRoot.children.length
    };
  });
  expect(cleared.features).toBe(0);
  expect(cleared.shadowChildren).toBe(0);
});

test('no popup opens when the zoom is outside the query bounds', async ({
  page
}) => {
  // The query link declares zoom min=0,max=6; zoom the view past it. The map's
  // zoom range is its layers' (as MapML.js), so first add a layer that reaches
  // further, as upstream's fixtures do ("Static MapML with tiles").
  await page.locator('mapml-viewer').evaluate(async (viewer) => {
    const layer = document.createElement('map-layer');
    layer.setAttribute('label', 'Static MapML with tiles');
    layer.setAttribute('checked', '');
    layer.innerHTML = `
      <map-meta name="zoom" content="min=0,max=10"></map-meta>
      <map-meta name="projection" content="${viewer.projection}"></map-meta>
      <map-tile zoom="0" row="0" col="0"
        src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="></map-tile>`;
    viewer.appendChild(layer);
    await viewer.whenLayersReady();
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        document.querySelector('mapml-viewer').map.getView().getMaxZoom()
      )
    )
    .toBe(10);
  await page.evaluate(() =>
    document.querySelector('mapml-viewer').map.getView().setZoom(7)
  );
  await clickCentre(page);
  await page.waitForTimeout(300);
  expect((await popupState(page)).hidden).toBe(true);
});
