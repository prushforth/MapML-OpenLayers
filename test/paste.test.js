import { expect, test } from '@playwright/test';

/**
 * Paste slice — ported from MapML.js's context-menu paste tests
 * (test/e2e/mapml-viewer/viewerContextMenu.test.js "Paste ...") and the
 * `Util._pasteLayer` behaviour in test/e2e/mapml-viewer/mapml-viewer.test.js.
 * The context-menu Paste item (and its `P` shortcut) reads the clipboard and
 * funnels through `Util._pasteLayer`, which appends a <map-layer> for pasted
 * <map-feature>/<map-layer> markup and ignores invalid input. URL (remote src)
 * and GeoJSON branches land with Phases 8 / 11 and are not exercised here.
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const menu = (page) =>
  page
    .locator('mapml-viewer')
    .locator(
      '.mapml-contextmenu:not(.mapml-submenu):not(.mapml-layer-menu):not(.mapml-extent-menu)'
    );

async function openMenu(page) {
  const canvas = page.locator('mapml-viewer canvas').first();
  await canvas.click({ button: 'right', position: { x: 120, y: 120 } });
  await expect(menu(page)).toBeVisible();
}

const layerLabels = (page) =>
  page.evaluate(() =>
    document.querySelector('mapml-viewer').layers.map((l) => l.label)
  );

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/feature.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
});

test('the menu exposes a Paste item with the P shortcut', async ({ page }) => {
  await openMenu(page);
  const paste = menu(page).locator('button[data-id="paste"]');
  await expect(paste).toContainText('Paste');
  await expect(paste.locator('kbd')).toHaveText('P');
});

test('pasting a <map-feature> appends a "Pasted Layer"', async ({ page }) => {
  await page.evaluate(() =>
    navigator.clipboard.writeText(
      `<map-feature zoom="2">
         <map-featurecaption>Pasted point</map-featurecaption>
         <map-geometry cs="gcrs">
           <map-point><map-coordinates>-63 45</map-coordinates></map-point>
         </map-geometry>
       </map-feature>`
    )
  );
  const before = await layerLabels(page);

  await openMenu(page);
  await page.keyboard.press('p');

  await page.waitForFunction(
    (n) => document.querySelector('mapml-viewer').layers.length === n + 1,
    before.length
  );
  const after = await layerLabels(page);
  expect(after).toEqual([...before, 'Pasted Layer']);
});

test('pasting a full <map-layer> appends it verbatim', async ({ page }) => {
  await page.evaluate(() =>
    navigator.clipboard.writeText(
      `<map-layer label="Verbatim" checked>
         <map-feature zoom="2">
           <map-geometry cs="gcrs">
             <map-point><map-coordinates>10 10</map-coordinates></map-point>
           </map-geometry>
         </map-feature>
       </map-layer>`
    )
  );
  const before = await layerLabels(page);

  await openMenu(page);
  await page.keyboard.press('p');

  await page.waitForFunction(
    (n) => document.querySelector('mapml-viewer').layers.length === n + 1,
    before.length
  );
  const after = await layerLabels(page);
  expect(after).toEqual([...before, 'Verbatim']);
});

test('pasting invalid text adds no layer', async ({ page }) => {
  await page.evaluate(() =>
    navigator.clipboard.writeText('not markup and not a url')
  );
  const before = await layerLabels(page);

  await openMenu(page);
  await page.keyboard.press('p');

  // Give the async paste a chance to (not) mutate the DOM.
  await page.waitForTimeout(200);
  const after = await layerLabels(page);
  expect(after).toEqual(before);
});
