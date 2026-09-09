import { expect, test } from '@playwright/test';

/**
 * Announce-movement slice — the OpenLayers port of MapML.js's
 * test/e2e/core/announceMovement.test.js. `M.options.announceMovement` (set via
 * a `<map-options>` element) opts the viewer into a visually-hidden live-region
 * `<output>` in its shadow root that spells out zoom / pan / bounds events for
 * screen-reader users; out-of-bounds moves also bounce the map back to the
 * previous history entry.
 *
 * Divergences from upstream:
 *   - Upstream targets both `<mapml-viewer>` and `<web-map>`; this port ships
 *     only `<mapml-viewer>`.
 *   - Upstream is a CBMTILE fixture. This retargets to an OSMTILE fixture with a
 *     narrow UK-shaped `<map-meta name="extent">` (see the fixture), starting at
 *     zoom 4 so a single coarse ArrowLeft leaves the layer's west bound.
 */

// 1×1 transparent PNG so tile requests never hit the network.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const AM_WEST = 'Reached west bound, panning west disabled';
const AM_MIN = 'At minimum zoom level, zoom out disabled zoom level 0';

const waitForOutput = (page, expected) =>
  page.waitForFunction(
    (want) => {
      const v = document.querySelector('mapml-viewer');
      return (
        (v.shadowRoot.querySelector('output')?.textContent ?? '') === want
      );
    },
    expected,
    { timeout: 3000 }
  );

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/announce-movement.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
  await page.locator('mapml-viewer').focus();
});

test('opt-in mounts a screen-reader <output> in the shadow root', async ({
  page
}) => {
  const shape = await page.evaluate(() => {
    const v = document.querySelector('mapml-viewer');
    const out = v.shadowRoot.querySelector('output');
    return {
      exists: out !== null,
      className: out?.className ?? null,
      role: out?.getAttribute('role') ?? null,
      ariaLive: out?.getAttribute('aria-live') ?? null,
      ariaAtomic: out?.getAttribute('aria-atomic') ?? null
    };
  });
  expect(shape.exists).toBe(true);
  expect(shape.className).toBe('mapml-screen-reader-output');
  expect(shape.role).toBe('status');
  expect(shape.ariaLive).toBe('polite');
  expect(shape.ariaAtomic).toBe('true');
});

test('a regular in-bounds pan announces "zoom level N"', async ({ page }) => {
  await page.keyboard.press('ArrowUp');
  await waitForOutput(page, 'zoom level 4');
});

test('zooming in announces the new zoom level', async ({ page }) => {
  await page.keyboard.press('Equal');
  await waitForOutput(page, 'zoom level 5');
});

test('reaching min zoom announces the boundary message', async ({ page }) => {
  // Start zoom 4; four Minus presses reach the layer's declared min zoom (0).
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Minus');
    await page.waitForTimeout(300);
  }
  await page.keyboard.press('Minus');
  await waitForOutput(page, AM_MIN);
});

test('panning past the west bound bounces back and announces the direction', async ({
  page
}) => {
  // Record every value the output takes so the transient direction message
  // (overwritten by the in-bounds re-announcement after the bounce) is caught
  // deterministically rather than raced.
  await page.evaluate(() => {
    const v = document.querySelector('mapml-viewer');
    const out = v.shadowRoot.querySelector('output');
    window.__amLog = [];
    window.__amObserver = new MutationObserver(() => {
      window.__amLog.push(out.textContent ?? '');
    });
    window.__amObserver.observe(out, {
      childList: true,
      characterData: true,
      subtree: true
    });
  });

  const startCenterX = await page.evaluate(
    () => document.querySelector('mapml-viewer').map.getView().getCenter()[0]
  );

  // One coarse (Shift) ArrowLeft at zoom 4 pans ~34° west — the viewport's east
  // edge falls west of the UK layer's west edge → out of bounds.
  await page.keyboard.press('Shift+ArrowLeft');
  await page.waitForTimeout(600);

  const log = await page.evaluate(() => window.__amLog);
  expect(log).toContain(AM_WEST);

  // The map bounced back: centre did not drift arbitrarily far west.
  const endCenterX = await page.evaluate(
    () => document.querySelector('mapml-viewer').map.getView().getCenter()[0]
  );
  expect(Math.abs(endCenterX - startCenterX)).toBeLessThan(1);

  // After the bounce the live region settles back on a plain zoom announcement.
  await waitForOutput(page, 'zoom level 4');

  await page.evaluate(() => window.__amObserver.disconnect());
});
