import { expect, test } from '@playwright/test';

/**
 * Keyboard slice — the single MapKeyboard interaction (replacing OpenLayers'
 * split KeyboardPan/KeyboardZoom) plus the map focus ring.
 *
 *   - Arrow keys pan; Shift+Arrow pans a coarse step, Ctrl+Arrow a fine step.
 *   - Alt+Arrow is reserved for history and must not pan.
 *   - +/- (and =) zoom by whole levels.
 *   - The viewport shows a focus ring when the viewer is keyboard-focused.
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const read = (page) =>
  page.evaluate(() => {
    const view = document.querySelector('mapml-viewer').map.getView();
    return {
      cx: view.getCenter()[0],
      cy: view.getCenter()[1],
      zoom: view.getZoom()
    };
  });

const reset = (page, center, zoom) =>
  page.evaluate(
    ({ center, zoom }) => {
      const view = document.querySelector('mapml-viewer').map.getView();
      view.setCenter(center);
      view.setZoom(zoom);
    },
    { center, zoom }
  );

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/history.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
  await page.locator('mapml-viewer').focus();
});

test('arrow keys pan 80px; Shift is 3x coarser and Ctrl 5x finer', async ({
  page
}) => {
  await reset(page, [0, 0], 1);
  const resolution = await page.evaluate(() =>
    document.querySelector('mapml-viewer').map.getView().getResolution()
  );
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(250);
  const base = (await read(page)).cx;
  expect(base / resolution).toBeCloseTo(80, 3);

  await reset(page, [0, 0], 1);
  await page.keyboard.press('Shift+ArrowRight');
  await page.waitForTimeout(250);
  const coarse = (await read(page)).cx;
  expect(coarse / base).toBeCloseTo(3, 1);

  await reset(page, [0, 0], 1);
  await page.keyboard.press('Control+ArrowRight');
  await page.waitForTimeout(250);
  const fine = (await read(page)).cx;
  expect(fine / base).toBeCloseTo(0.2, 1);
});

test('Alt+Arrow does not pan (reserved for history)', async ({ page }) => {
  await reset(page, [0, 0], 1);
  await page.keyboard.press('Alt+ArrowRight');
  await page.waitForTimeout(250);
  const { cx } = await read(page);
  expect(cx).toBeCloseTo(0, 3);
});

test('+/- and = zoom by whole levels', async ({ page }) => {
  await reset(page, [0, 0], 4);
  await page.keyboard.press('+');
  await page.waitForTimeout(250);
  expect((await read(page)).zoom).toBe(5);

  await reset(page, [0, 0], 4);
  await page.keyboard.press('-');
  await page.waitForTimeout(250);
  expect((await read(page)).zoom).toBe(3);

  await reset(page, [0, 0], 4);
  await page.keyboard.press('=');
  await page.waitForTimeout(250);
  expect((await read(page)).zoom).toBe(5);
});

test('the viewport shows a focus ring on keyboard focus', async ({ page }) => {
  // A fresh Tab establishes the keyboard modality that :focus-visible needs.
  await page.goto('/test/fixtures/history.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
  await page.keyboard.press('Tab');
  const ring = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    // The whole-map ring is a ::after overlay on OL's top-most map child so it
    // paints above the tile canvas (an inset outline on .mapml-container is
    // hidden beneath it).
    const viewport = viewer.shadowRoot.querySelector('.ol-viewport');
    const cs = getComputedStyle(viewport, '::after');
    return {
      focused: document.activeElement === viewer,
      style: cs.outlineStyle,
      width: parseFloat(cs.outlineWidth),
      color: cs.outlineColor
    };
  });
  expect(ring.focused).toBe(true);
  expect(ring.style).toBe('solid');
  expect(ring.width).toBeGreaterThan(0);
  // Owned focus-ring colour (--mapml-focus-ring-color: #e59700), shared with the
  // controls and feature ring.
  expect(ring.color).toBe('rgb(229, 151, 0)');
});
