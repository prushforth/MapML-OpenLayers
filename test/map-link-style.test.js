import { expect, test } from '@playwright/test';

/**
 * Phase 9 styles slice. Verifies `<map-link rel="style" | "self style">` — the
 * layer-control alternate-style radio group. Ported from MapML-MapLibre's
 * map-link-style.spec.ts (itself mirroring MapML.js `getAlternateStyles` +
 * `changestyle`), asserting native OpenLayers/`<map-layer>` state.
 *
 * A remote `<map-layer src>` whose fetched doc advertises two style links
 * surfaces them as a `<details class="mapml-layer-item-style">` in the layer
 * control; the `self style` link is checked; clicking the alternate rewrites the
 * layer's `src` and re-fetches, and the new doc's own `self style` becomes checked.
 */

async function styleGroup(page) {
  return page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const details = viewer.shadowRoot.querySelector('.mapml-layer-item-style');
    if (!details) return null;
    const radios = [...details.querySelectorAll('input[type="radio"]')];
    const labels = [...details.querySelectorAll('label')].map(
      (l) => l.textContent
    );
    const checked = radios.findIndex((r) => r.checked);
    return {
      summary: details.querySelector('summary').textContent,
      count: radios.length,
      labels,
      uniqueNames: new Set(radios.map((r) => r.name)).size,
      checkedLabel: labels[checked]
    };
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/map-link-style.html', { waitUntil: 'load' });
  // Remote doc grafted (extent present) and the style group rendered.
  await page.waitForFunction(() => {
    const layer = document.querySelector('#style-layer');
    const viewer = document.querySelector('mapml-viewer');
    return (
      layer?.shadowRoot?.querySelector('map-extent') &&
      viewer?.shadowRoot?.querySelector('.mapml-layer-item-style')
    );
  });
});

test('two style links render a labelled radio group', async ({ page }) => {
  const group = await styleGroup(page);
  expect(group.summary).toBe('Style');
  expect(group.count).toBe(2);
  expect(group.labels).toEqual(['Light', 'Dark']);
  // Both radios share one name so they form a single mutually-exclusive group.
  expect(group.uniqueNames).toBe(1);
});

test('the "self style" link is the initially-checked radio', async ({
  page
}) => {
  expect((await styleGroup(page)).checkedLabel).toBe('Light');
});

test('choosing the alternate style re-fetches the layer', async ({ page }) => {
  await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const details = viewer.shadowRoot.querySelector('.mapml-layer-item-style');
    const inputs = [...details.querySelectorAll('input[type="radio"]')];
    const labels = [...details.querySelectorAll('label')];
    inputs[labels.findIndex((l) => l.textContent === 'Dark')].click();
  });

  // The layer swapped its src and re-fetched the dark document.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .querySelector('#style-layer')
            .shadowRoot?.querySelector('map-title')?.textContent
      )
    )
    .toBe('Dark style');

  // After the rebuild the dark document's own "self style" radio is checked.
  await expect.poll(() => styleGroup(page).then((g) => g.checkedLabel)).toBe(
    'Dark'
  );
});
