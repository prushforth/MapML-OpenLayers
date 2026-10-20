import { expect, test } from '@playwright/test';

/**
 * `controlslist="search"` — the opt-in top-left magnifier ({@link SearchButton})
 * and its slide-in panel. Focused here on the responsive close affordance
 * (DE-3): on a map that is narrower than the panel + close ledge — e.g. a
 * phone-sized map that isn't the full width of the screen — the close button
 * must stay on-screen so the panel can always be dismissed without reloading.
 *
 * The fixture map is 240px wide (< the upstream 250px panel + 24px ledge), so a
 * fixed-width panel would clip the close button off the right edge.
 */
const FIXTURE = '/test/fixtures/search.html';

async function gotoFixture(page) {
  await page.goto(FIXTURE, { waitUntil: 'load' });
  await page.waitForFunction(
    () => !!document.querySelector('mapml-viewer')?.shadowRoot?.querySelector(
      '.mapml-search-button'
    )
  );
}

test.beforeEach(async ({ page }) => {
  await gotoFixture(page);
});

test('the search button installs with the token and enables for a rel=search layer', async ({
  page
}) => {
  const disabled = await page.evaluate(() =>
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-search-button')
      .getAttribute('aria-disabled')
  );
  expect(disabled).toBe('false');
});

// Top of each top-left control relative to the map, keyed by name. A control
// excluded by controlslist is hidden rather than removed, so a zero-sized box
// means "not in the column".
function columnTops(page) {
  return page.evaluate(() => {
    const shadow = document.querySelector('mapml-viewer').shadowRoot;
    const map = shadow.querySelector('.mapml-container').getBoundingClientRect();
    const top = (sel) => {
      const el = shadow.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return null;
      return { top: r.top - map.top, bottom: r.bottom - map.top };
    };
    return {
      zoom: top('.ol-zoom'),
      search: top('.mapml-search-control'),
      reload: top('.mapml-reload-button'),
      fullscreen: top('.mapml-fullscreen-button')
    };
  });
}

test('the search button stacks between zoom and reload without overlapping', async ({
  page
}) => {
  const c = await columnTops(page);
  // Vertical order: zoom, search, reload, fullscreen.
  expect(c.zoom.top).toBeLessThan(c.search.top);
  expect(c.search.top).toBeLessThan(c.reload.top);
  expect(c.reload.top).toBeLessThan(c.fullscreen.top);
  // No overlap: search starts below the zoom bar's bottom edge.
  expect(c.search.top).toBeGreaterThanOrEqual(c.zoom.bottom - 0.5);
  expect(c.reload.top).toBeGreaterThanOrEqual(c.search.bottom - 0.5);
});

test('search keeps its place before reload when zoom is excluded (nozoom)', async ({
  page
}) => {
  await page.evaluate(() =>
    document
      .querySelector('mapml-viewer')
      .setAttribute('controlslist', 'search nozoom')
  );
  const c = await columnTops(page);
  expect(c.zoom).toBeNull();
  // Search rises to the top of the column but still precedes reload.
  expect(c.search.top).toBeLessThan(c.reload.top);
  expect(c.reload.top).toBeGreaterThanOrEqual(c.search.bottom - 0.5);
  // No leftover gap: search sits at the top (~.5em ≈ 8px).
  expect(c.search.top).toBeLessThan(16);
});

test('the close affordance stays on-screen and dismisses the panel on a narrow map', async ({
  page
}) => {
  // Open the panel.
  await page.evaluate(() =>
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-search-button')
      .click()
  );
  await page.waitForFunction(() =>
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-search-panel')
      ?.classList.contains('mapml-search-panel-open')
  );

  // The close button must be fully inside the map area (not clipped off the
  // right edge), and actually visible.
  const rects = await page.evaluate(() => {
    const shadow = document.querySelector('mapml-viewer').shadowRoot;
    const close = shadow.querySelector('.mapml-search-close');
    const map = shadow.querySelector('.mapml-container');
    const c = close.getBoundingClientRect();
    const m = map.getBoundingClientRect();
    return {
      visibility: getComputedStyle(close).visibility,
      closeLeft: c.left,
      closeRight: c.right,
      closeWidth: c.width,
      mapLeft: m.left,
      mapRight: m.right
    };
  });
  expect(rects.visibility).toBe('visible');
  expect(rects.closeWidth).toBeGreaterThan(0);
  expect(rects.closeLeft).toBeGreaterThanOrEqual(rects.mapLeft);
  // The trap this guards against: close.right spilling past the map's right edge.
  expect(rects.closeRight).toBeLessThanOrEqual(rects.mapRight + 0.5);

  // Clicking it dismisses the panel — proving it is reachable and usable.
  await page.evaluate(() =>
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-search-close')
      .click()
  );
  await page.waitForFunction(() =>
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-search-panel')
      ?.hasAttribute('hidden')
  );
});
