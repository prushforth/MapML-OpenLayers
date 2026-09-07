import { expect, test } from '@playwright/test';

/**
 * Phase 5 feature a11y slice. Verifies the map-level `FeatureIndex`: a DOM
 * overlay of focusable `<button>` proxies over canvas-rendered features (the
 * OpenLayers analog of MapML.js's focusable SVG `<g>`/`<path>`), plus the popup
 * skip-button navigation bar. Ported from MapML.js's
 * `test/e2e/core/featureNavigation.test.js` + `popupTabNavigation.test.js`,
 * asserting against the proxy overlay + `shadowRoot.activeElement` instead of
 * Leaflet's `.leaflet-interactive` SVG paths.
 *
 * Fixture order (distance-sorted from centre): center, east, west, north.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/feature-a11y.html', { waitUntil: 'load' });
  // Wait for the four proxies to be built by the FeatureIndex.
  await page.waitForFunction(() => {
    const viewer = document.querySelector('mapml-viewer');
    return (
      viewer?.shadowRoot?.querySelectorAll('.mapml-feature-focus-proxy')
        .length === 4
    );
  });
});

// id of the <map-feature> whose proxy currently holds focus, or null.
function activeFeatureId(page) {
  return page.evaluate(() => {
    const active = document.querySelector('mapml-viewer').shadowRoot
      .activeElement;
    return active?._featureEl?.id ?? null;
  });
}

function focusNearestProxy(page) {
  // Focus the single tab-stop (tabindex=0) proxy, i.e. the nearest feature.
  return page.evaluate(() => {
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-feature-focus-proxy[tabindex="0"]')
      .focus();
  });
}

test('exactly one proxy is a tab stop; the rest are removed from tab order', async ({
  page
}) => {
  const tabIndexes = await page.evaluate(() =>
    [
      ...document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelectorAll('.mapml-feature-focus-proxy')
    ].map((p) => p.tabIndex)
  );
  expect(tabIndexes.filter((t) => t === 0)).toHaveLength(1);
  expect(tabIndexes.filter((t) => t === -1)).toHaveLength(3);
});

test('the nearest-to-centre feature is the tab stop', async ({ page }) => {
  const nearestId = await page.evaluate(
    () =>
      document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.mapml-feature-focus-proxy[tabindex="0"]')
        ._featureEl.id
  );
  expect(nearestId).toBe('center');
});

test('features are the first tab stop after the map (before the controls)', async ({
  page
}) => {
  await page.locator('mapml-viewer').focus();
  await page.keyboard.press('Tab');
  const active = await page.evaluate(() => {
    const el = document.querySelector('mapml-viewer').shadowRoot.activeElement;
    return {
      isProxy: el?.classList.contains('mapml-feature-focus-proxy') ?? false,
      featureId: el?._featureEl?.id ?? null
    };
  });
  expect(active.isProxy).toBe(true);
  expect(active.featureId).toBe('center');
});

test('ArrowDown/ArrowRight advance focus through features in distance order', async ({
  page
}) => {
  await focusNearestProxy(page);
  expect(await activeFeatureId(page)).toBe('center');
  await page.keyboard.press('ArrowDown');
  expect(await activeFeatureId(page)).toBe('east');
  await page.keyboard.press('ArrowRight');
  expect(await activeFeatureId(page)).toBe('west');
  await page.keyboard.press('ArrowDown');
  expect(await activeFeatureId(page)).toBe('north');
});

test('at the last feature, ArrowDown wraps to the first', async ({ page }) => {
  await focusNearestProxy(page);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  expect(await activeFeatureId(page)).toBe('north');
  await page.keyboard.press('ArrowDown');
  expect(await activeFeatureId(page)).toBe('center');
});

test('at the first feature, ArrowUp/ArrowLeft wraps to the last', async ({
  page
}) => {
  await focusNearestProxy(page);
  await page.keyboard.press('ArrowUp');
  expect(await activeFeatureId(page)).toBe('north');
  await page.keyboard.press('ArrowLeft');
  expect(await activeFeatureId(page)).toBe('west');
});

test('the map-feature focus() method focuses the feature proxy', async ({
  page
}) => {
  await page.evaluate(() =>
    document.querySelector('map-feature#center').focus()
  );
  expect(await activeFeatureId(page)).toBe('center');
  const ringShown = await page.evaluate(
    () =>
      document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.mapml-feature-focus-ring').style.display ===
      'block'
  );
  expect(ringShown).toBe(true);
});

test('the map-feature blur() method returns focus to the map', async ({
  page
}) => {
  await page.evaluate(() =>
    document.querySelector('map-feature#center').focus()
  );
  expect(await activeFeatureId(page)).toBe('center');
  await page.evaluate(() => document.querySelector('map-feature#center').blur());
  // Focus left the proxy; the feature ring is hidden and no proxy is active.
  expect(await activeFeatureId(page)).toBe(null);
  const ringHidden = await page.evaluate(
    () =>
      document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.mapml-feature-focus-ring').style.display ===
      'none'
  );
  expect(ringHidden).toBe(true);
});

test('Enter on a focused feature opens its properties popup', async ({
  page
}) => {
  await focusNearestProxy(page);
  await page.keyboard.press('Enter');
  const hidden = await page.evaluate(
    () =>
      document.querySelector('mapml-viewer').shadowRoot.querySelector(
        '.mapml-popup'
      ).hidden
  );
  expect(hidden).toBe(false);
});

test('Escape closes the popup and returns focus to the feature', async ({
  page
}) => {
  await focusNearestProxy(page);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  const hidden = await page.evaluate(
    () =>
      document.querySelector('mapml-viewer').shadowRoot.querySelector(
        '.mapml-popup'
      ).hidden
  );
  expect(hidden).toBe(true);
  expect(await activeFeatureId(page)).toBe('center');
});

test('the popup carries the five-item skip-button nav bar with a feature count', async ({
  page
}) => {
  await focusNearestProxy(page);
  await page.keyboard.press('Enter');
  const nav = await page.evaluate(() => {
    const popup = document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-popup');
    const buttons = [
      ...popup.querySelectorAll('.mapml-focus-buttons .mapml-popup-button')
    ].map((b) => b.title);
    return {
      buttonTitles: buttons,
      count: popup.querySelector('.mapml-feature-count')?.textContent
    };
  });
  expect(nav.buttonTitles).toHaveLength(4);
  // An inline (non-query) feature popup represents a single feature: 1/1.
  expect(nav.count).toBe('1/1');
});

test('the popup Next-feature button focuses the next feature', async ({
  page
}) => {
  await focusNearestProxy(page);
  await page.keyboard.press('Enter');
  await page.evaluate(() => {
    const popup = document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-popup');
    // Order: focus-map, prev, [count], next, focus-controls.
    popup.querySelectorAll('.mapml-popup-button')[2].click();
  });
  expect(await activeFeatureId(page)).toBe('east');
  // Popup closes when navigating to the next feature.
  const hidden = await page.evaluate(
    () =>
      document.querySelector('mapml-viewer').shadowRoot.querySelector(
        '.mapml-popup'
      ).hidden
  );
  expect(hidden).toBe(true);
});

test('the popup Focus-map button closes the popup and focuses the map', async ({
  page
}) => {
  await focusNearestProxy(page);
  await page.keyboard.press('Enter');
  await page.evaluate(() => {
    const popup = document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-popup');
    popup.querySelectorAll('.mapml-popup-button')[0].click();
  });
  const mapFocused = await page.evaluate(
    () => document.activeElement === document.querySelector('mapml-viewer')
  );
  expect(mapFocused).toBe(true);
});
