import { expect, test } from '@playwright/test';

/**
 * Copy submenu of the map context menu — ported from MapML.js's
 * test/e2e/mapml-viewer/viewerContextMenu.test.js ("Submenu, copy ..."). The
 * "Copy" item opens a submenu with Map / Extent / Location; each writes to the
 * clipboard (whole-viewer markup, a <map-meta name="extent">, or a
 * <map-feature> at the clicked location, in the default extent/location CS).
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const item = (page, id) => page.locator(`button[data-id="${id}"]`);
const subItem = (page, id) =>
  page.locator(`#mapml-copy-submenu button[data-id="${id}"]`);
const canvas = (page) => page.locator('mapml-viewer canvas').first();

async function openMenu(page) {
  await canvas(page).click({ button: 'right', position: { x: 120, y: 120 } });
  await expect(item(page, 'copy')).toBeVisible();
}

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/history.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
});

test('the menu has a Copy item that opens a submenu', async ({ page }) => {
  await openMenu(page);
  const copy = item(page, 'copy');
  await expect(copy).toContainText('Copy');
  await expect(copy).toHaveAttribute('aria-haspopup', 'true');
  await copy.hover();
  await expect(page.locator('#mapml-copy-submenu')).toBeVisible();
  await expect(subItem(page, 'copy-map')).toContainText('Map');
  await expect(subItem(page, 'copy-extent')).toContainText('Extent');
  await expect(subItem(page, 'copy-location')).toContainText('Location');
});

test('ArrowRight on Copy opens the submenu via keyboard', async ({ page }) => {
  await page.evaluate(() => document.querySelector('mapml-viewer').focus());
  await page.keyboard.press('Shift+F10');
  await expect(item(page, 'copy')).toBeVisible();
  // Back is the first (focused) item; walk down to Copy, then open it.
  await page.keyboard.press('ArrowUp'); // wrap to the last enabled item
  // Move focus onto the Copy item explicitly, then ArrowRight.
  await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const cm = viewer._contextMenu;
    const idx = cm._items.findIndex((it) => it.id === 'copy');
    cm._focusItem(idx);
  });
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#mapml-copy-submenu')).toBeVisible();
});

test('Copy Map copies the whole viewer markup', async ({ page }) => {
  await openMenu(page);
  await item(page, 'copy').hover();
  await subItem(page, 'copy-map').click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const expected = await page.evaluate(
    () => document.querySelector('mapml-viewer').outerHTML
  );
  expect(copied).toBe(expected);
});

test('Copy Extent copies a <map-meta name="extent"> in pcrs', async ({
  page
}) => {
  await page.evaluate(() => {
    document.querySelector('mapml-viewer')._contextMenu.defExtCS = 'pcrs';
  });
  await openMenu(page);
  await item(page, 'copy').hover();
  await subItem(page, 'copy-extent').click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const expected = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const tL = viewer.extent.topLeft.pcrs;
    const bR = viewer.extent.bottomRight.pcrs;
    return `<map-meta name="extent" content="top-left-easting=${Math.round(
      tL.horizontal
    )}, top-left-northing=${Math.round(
      tL.vertical
    )}, bottom-right-easting=${Math.round(
      bR.horizontal
    )}, bottom-right-northing=${Math.round(bR.vertical)}"></map-meta>`;
  });
  expect(copied).toBe(expected);
});

test('Copy Location copies a <map-feature> in gcrs at the map centre', async ({
  page
}) => {
  await page.evaluate(() => {
    document.querySelector('mapml-viewer')._contextMenu.defLocCS = 'gcrs';
    document.querySelector('mapml-viewer').focus();
  });
  // Keyboard-open anchors the click location to the view centre.
  await page.keyboard.press('Shift+F10');
  await expect(item(page, 'copy')).toBeVisible();
  await item(page, 'copy').hover();
  await subItem(page, 'copy-location').click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const expected = await page.evaluate(async () => {
    const viewer = document.querySelector('mapml-viewer');
    const crs = window.M[viewer.projection];
    const c = viewer.map.getView().getCenter();
    const { toBounds } = await import('/src/mapml/geometry/Bounds.js');
    const f = window.M.Util._convertAndFormatPCRS(
      toBounds([c[0], c[1]], [c[0], c[1]]),
      crs,
      viewer.projection
    );
    return {
      zoom: viewer.zoom,
      coords: `${f.topLeft.gcrs.horizontal.toFixed(
        6
      )} ${f.topLeft.gcrs.vertical.toFixed(6)}`
    };
  });
  expect(copied).toContain(`<map-feature zoom="${expected.zoom}">`);
  expect(copied).toContain('Copied OSMTILE gcrs location');
  expect(copied).toContain('<map-geometry cs="gcrs">');
  expect(copied).toContain(
    `<map-coordinates>${expected.coords}</map-coordinates>`
  );
});
