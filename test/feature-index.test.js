import { expect, test } from '@playwright/test';

/**
 * `controlslist="featureindex"` — the megaphone toggle button plus the
 * feature-index accessibility overlay it drives (a centred reticle box and an
 * `aria-live` list of the features overlapping it, numbered 1..7 with 8/9
 * paging). Ported from MapML.js's `test/e2e/core/featureIndexOverlayResults`
 * spec and MapML-MapLibre's `feature-index-control` / `controls-list` specs
 * (the control is a MapLibre addition, not in MapML.js), asserting against the
 * overlay DOM in the viewer shadow root.
 */

const FIXTURE = '/test/fixtures/feature-index.html';

async function gotoFixture(page) {
  await page.goto(FIXTURE, { waitUntil: 'load' });
  await page.waitForFunction(() => {
    const viewer = document.querySelector('mapml-viewer');
    return (
      !!viewer?.shadowRoot?.querySelector('.mapml-feature-index-button button') &&
      viewer.shadowRoot.querySelectorAll('.mapml-feature-focus-proxy').length >= 8
    );
  });
}

function indexButton(page) {
  return page
    .locator('mapml-viewer')
    .locator('.mapml-feature-index-button button');
}

function boxHidden(page) {
  return page.evaluate(() => {
    const box = document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-feature-index-box');
    return box ? box.hasAttribute('hidden') : null;
  });
}

function indexContent(page) {
  return page.evaluate(() => {
    const body = document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-feature-index-content');
    return {
      spanCount: body.childElementCount,
      text: body.textContent,
      firstKey: body.querySelector('kbd')?.textContent ?? ''
    };
  });
}

test.beforeEach(async ({ page }) => {
  await gotoFixture(page);
});

test('the megaphone button installs only with the featureindex token', async ({
  page
}) => {
  await expect(indexButton(page)).toHaveCount(1);
  await page.evaluate(() => {
    document.querySelector('mapml-viewer').setAttribute('controlslist', '');
  });
  await expect(
    page.locator('mapml-viewer').locator('.mapml-feature-index-button')
  ).toHaveCount(0);
  // Re-adding the token reinstalls it.
  await page.evaluate(() => {
    document
      .querySelector('mapml-viewer')
      .setAttribute('controlslist', 'featureindex');
  });
  await expect(indexButton(page)).toHaveCount(1);
});

test('the button carries the localized label and toggles aria-pressed + reticle', async ({
  page
}) => {
  await expect(indexButton(page)).toHaveAttribute('aria-label', 'Feature index');
  await expect(indexButton(page)).toHaveAttribute('aria-pressed', 'false');
  expect(await boxHidden(page)).toBe(true);

  await indexButton(page).click();
  await expect(indexButton(page)).toHaveAttribute('aria-pressed', 'true');
  expect(await boxHidden(page)).toBe(false);

  await indexButton(page).click();
  await expect(indexButton(page)).toHaveAttribute('aria-pressed', 'false');
  expect(await boxHidden(page)).toBe(true);
});

test('the tab order is host -> one feature -> controls in corner order (TR before BR)', async ({
  page
}) => {
  // Controls sit in a single OpenLayers container; assert they are ordered by
  // logical corner (top-right Layers + Feature index, then bottom-right
  // Attribution) so the tab order is spatial, not add-order.
  const corners = await page.evaluate(() =>
    Array.from(
      document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.ol-overlaycontainer-stopevent')
        .querySelectorAll(':scope > [data-mapml-corner]')
    ).map((c) => c.dataset.mapmlCorner)
  );
  expect(corners).toEqual(['top-right', 'top-right', 'bottom-right']);

  // Walk the real tab sequence: viewer host, exactly one feature stop, then the
  // three controls in that corner order.
  await page.evaluate(() => document.body.focus());
  const seq = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    seq.push(
      await page.evaluate(() => {
        const v = document.querySelector('mapml-viewer');
        if (document.activeElement !== v) return document.activeElement?.tagName;
        const el = v.shadowRoot.activeElement;
        if (!el) return 'host';
        if (el.classList.contains('mapml-feature-focus-proxy')) return 'feature';
        return el.getAttribute('aria-label') || el.closest('.ol-control')?.querySelector('[aria-label]')?.getAttribute('aria-label');
      })
    );
  }
  expect(seq).toEqual([
    'host',
    'feature',
    'Layers',
    'Feature index',
    'Map data attribution'
  ]);
});

test('the overlay lists the features overlapping the reticle', async ({
  page
}) => {
  await indexButton(page).click();
  const { spanCount, text, firstKey } = await indexContent(page);
  // 7 numbered features + the "More results" (9) paging row.
  expect(spanCount).toBe(8);
  expect(firstKey).toBe('1');
  expect(text).toContain('Feature 0');
  expect(text).not.toContain('No features found');
  expect(text).toContain('More results');
});

test('number keys 9 / 8 page forward and back through the results', async ({
  page
}) => {
  await indexButton(page).click();
  await page.keyboard.press('9');
  let content = await indexContent(page);
  // Page two: the 8th feature (key resets to 1) + the "Previous results" row.
  expect(content.spanCount).toBe(2);
  expect(content.text).toContain('Feature 7');
  expect(content.text).toContain('Previous results');

  await page.keyboard.press('8');
  content = await indexContent(page);
  expect(content.spanCount).toBe(8);
  expect(content.text).toContain('Feature 0');
});

test('number key 1 activates the first feature and opens its popup', async ({
  page
}) => {
  await indexButton(page).click();
  await page.keyboard.press('1');
  await expect(
    page.locator('mapml-viewer').locator('.mapml-popup')
  ).toBeVisible();
  await expect(
    page.locator('mapml-viewer').locator('.mapml-popup-content')
  ).toContainText('Feature 0');
});

test('a pointerdown on the map surface refocuses the viewport so number keys work after a mouse pan', async ({
  page
}) => {
  await indexButton(page).click();
  // OpenLayers (unlike Leaflet) doesn't focus the viewport on a mouse-drag pan,
  // so focus can fall outside the map, leaving the number-key handler dead.
  await page.evaluate(() => document.body.focus());
  // A pointerdown on the map surface must restore focus to the viewport.
  await page.evaluate(() => {
    document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.ol-layers')
      .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  });
  const focused = await page.evaluate(
    () =>
      document.querySelector('mapml-viewer').shadowRoot.activeElement?.className
  );
  expect(focused).toContain('ol-viewport');
  await page.keyboard.press('1');
  await expect(
    page.locator('mapml-viewer').locator('.mapml-popup')
  ).toBeVisible();
});

test('activating a property-less feature dismisses an open popup', async ({
  page
}) => {
  await indexButton(page).click();
  // Feature 0 has <map-properties> -> popup opens.
  await page.keyboard.press('1');
  await expect(
    page.locator('mapml-viewer').locator('.mapml-popup')
  ).toBeVisible();
  // Feature 1 has no <map-properties>; activating it must dismiss the popup
  // rather than leave Feature 0's popup masquerading as Feature 1's.
  await page.keyboard.press('2');
  await expect(
    page.locator('mapml-viewer').locator('.mapml-popup')
  ).toBeHidden();
});


test('panning the cluster off the reticle shows "No features found" with the reticle still visible', async ({
  page
}) => {
  await indexButton(page).click();
  // Move the view far east of the cluster (view-projection metres, EPSG:3857).
  await page.evaluate(() => {
    document
      .querySelector('mapml-viewer')
      .map.getView()
      .setCenter([16697923, 0]);
  });
  await page.waitForFunction(() => {
    const body = document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-feature-index-content');
    return body && body.textContent.includes('No features found');
  });
  expect(await boxHidden(page)).toBe(false);
});

test('a user preference forces the overlay on and disables the button', async ({
  page
}) => {
  // Dedicated fixture: <map-options> forces featureIndexOverlayOption on before
  // the viewer connects (GlobalM merges it into M.options at module init).
  await page.goto('/test/fixtures/feature-index-preference.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() => {
    const v = document.querySelector('mapml-viewer');
    return !!v?.shadowRoot?.querySelector('.mapml-feature-index-button button');
  });

  expect(await boxHidden(page)).toBe(false);
  await expect(indexButton(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(indexButton(page)).toBeDisabled();
  await expect(indexButton(page)).toHaveAttribute('aria-disabled', 'true');

  // Clicking is a no-op — an a11y preference can't be overridden from the UI.
  await indexButton(page).click({ force: true });
  expect(await boxHidden(page)).toBe(false);
  await expect(indexButton(page)).toHaveAttribute('aria-pressed', 'true');
});
