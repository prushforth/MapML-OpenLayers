import { expect, test } from '@playwright/test';

/**
 * The feature-index accessibility overlay (a centred reticle box and an
 * `aria-live` list of the features overlapping it, numbered 1..7 with 8/9
 * paging), switched on with the `controlslist="featureindex"` button. The
 * control itself is tested in mapml-test core/featureIndexControl.test.js,
 * and the results list, its paging and number keys in
 * core/featureIndexOverlayResults.test.js. What remains here is the control
 * tab order, OpenLayers' pointerdown refocus, and how number-key popups are
 * dismissed.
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

test.beforeEach(async ({ page }) => {
  await gotoFixture(page);
});

test('the tab order is host -> one feature -> controls in corner order (TR before BR)', async ({
  page
}) => {
  // Controls sit in a single OpenLayers container; assert they are ordered by
  // logical corner (top-left Zoom/Search/Reload/Fullscreen, then top-right
  // Layers/Static/Feature index, then bottom-left Scale bar, then bottom-right
  // Attribution/Locate) so the tab order is spatial, not add-order. Every
  // control is created regardless of the attributes (which only decide
  // `hidden`), so controls with no controlslist token are present here too.
  const corners = await page.evaluate(() =>
    Array.from(
      document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.ol-overlaycontainer-stopevent')
        .querySelectorAll(':scope > [data-mapml-corner]')
    ).map((c) => c.dataset.mapmlCorner)
  );
  expect(corners).toEqual([
    'top-left',
    'top-left',
    'top-left',
    'top-left',
    'top-right',
    'top-right',
    'top-right',
    'bottom-left',
    'bottom-right',
    'bottom-right'
  ]);

  // Walk the real tab sequence: viewer host, exactly one feature stop, then the
  // controls, whose corners must appear in spatial order (top-left before
  // top-right before bottom-right). Match each stop to its control's corner
  // rather than a localized label so the assertion is order-focused.
  const CORNER_RANK = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
  await page.evaluate(() => document.body.focus());
  const seq = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer');
      if (document.activeElement !== v) return { kind: 'outside' };
      const el = v.shadowRoot.activeElement;
      if (!el) return { kind: 'host' };
      if (el.classList.contains('mapml-feature-focus-proxy'))
        return { kind: 'feature' };
      return {
        kind: 'control',
        corner: el.closest('[data-mapml-corner]')?.dataset.mapmlCorner
      };
    });
    if (stop.kind === 'outside') break;
    seq.push(stop);
  }

  expect(seq[0]).toEqual({ kind: 'host' });
  // Exactly one feature tab stop (arrow keys move between features).
  expect(seq.filter((s) => s.kind === 'feature')).toHaveLength(1);
  expect(seq[1]).toEqual({ kind: 'feature' });

  // Every remaining stop is a control; their corners are non-decreasing in
  // spatial rank and cover all four occupied corners (the bottom-left scale bar
  // is itself a tab stop carrying the spelled-out scale as its aria-label).
  const controlCorners = seq
    .filter((s) => s.kind === 'control')
    .map((s) => s.corner);
  const ranks = controlCorners.map((c) => CORNER_RANK.indexOf(c));
  expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  expect(new Set(controlCorners)).toEqual(
    new Set(['top-left', 'top-right', 'bottom-left', 'bottom-right'])
  );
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

test('Escape from a popup returns focus to the map while the overlay is on', async ({
  page
}) => {
  await indexButton(page).click();
  await page.keyboard.press('1');
  await expect(
    page.locator('mapml-viewer').locator('.mapml-popup')
  ).toBeVisible();
  expect(await boxHidden(page)).toBe(true);
  // MapML.js binds focusMap (not focusFeature) while the overlay is on, so
  // the map regains focus and the reticle shows again.
  await page.keyboard.press('Escape');
  await expect(
    page.locator('mapml-viewer').locator('.mapml-popup')
  ).toBeHidden();
  await expect.poll(() => boxHidden(page)).toBe(false);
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
