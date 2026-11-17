import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Localization — a port of MapML.js's
 * `test/e2e/mapml-viewer/localization.test.js`, adapted to the OpenLayers
 * control set. Values are DYNAMICALLY SOURCED, never hard-coded:
 *
 *   - `english`  = `M.options.localeEn` (the en bundle, a deep copy taken at
 *                  init from `generated-locale`),
 *   - `french`   = `M.options.localeFr`,
 *   - `ukrainian`= `mapml-extension`'s `uk/messages.json`, flattened here the
 *                  same way `load-locales.js` does for en/fr and injected via
 *                  `page.addInitScript` (`window.__browserLocale`). The fixture
 *                  builds its `<map-options>` from that global before the viewer
 *                  connects, simulating the mapml browser extension supplying a
 *                  user's configured locale. The `#ukrainian` viewer uses
 *                  `lang="browser-language"`, so it falls through the `:lang()`
 *                  picker to `M.options.locale` (this override). Sourcing uk
 *                  from node_modules means the test never drifts from the
 *                  extension's catalogue.
 *
 * Surfaces exercised are those the OL port has ported: context menu, layer
 * control, top-left controls (zoom / reload / fullscreen), feature popup focus
 * buttons and the attribution keyboard-shortcuts dialog. Upstream's search and
 * location-tracking sections are omitted until those controls land (Phase 10).
 */

// 1×1 transparent PNG so tile requests never hit the network.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const LANGUAGES = ['english', 'french', 'ukrainian'];

// Load a mapml-extension locale straight from node_modules and flatten it the
// same way load-locales.js does for en/fr, so the test never drifts from the
// extension's message catalogue.
function loadLocale(lang) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const file = path.resolve(
    here,
    `../node_modules/mapml-extension/src/_locales/${lang}/messages.json`
  );
  const messages = JSON.parse(fs.readFileSync(file, 'utf-8'));
  return Object.keys(messages).reduce((acc, key) => {
    if (key !== 'extName' && key !== 'extDescription') {
      acc[key] = messages[key].message;
    }
    return acc;
  }, {});
}

const ukLocale = loadLocale('uk');

let enLocale, frLocale, locales;

const viewer = (page, lang) => page.locator(`[data-testid="${lang}"]`);

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  // Inject the Ukrainian locale before navigation so the fixture's head script
  // reads it (document_start) and builds <map-options> before the viewer connects.
  await page.addInitScript((locale) => {
    window.__browserLocale = locale;
  }, ukLocale);
  await page.goto('/test/fixtures/localization.html', { waitUntil: 'load' });
  await page.waitForFunction(
    (ids) =>
      Boolean(window.M?.options?.localeEn) &&
      ids.every((id) => document.querySelector(`[data-testid="${id}"]`)?.map),
    LANGUAGES
  );

  enLocale = await page.evaluate(() => window.M.options.localeEn);
  frLocale = await page.evaluate(() => window.M.options.localeFr);
  locales = { english: enLocale, french: frLocale, ukrainian: ukLocale };
});

test('all three locales expose the same keys', () => {
  for (const key in enLocale) {
    expect(frLocale[key], `fr missing ${key}`).toBeTruthy();
    expect(ukLocale[key], `uk missing ${key}`).toBeTruthy();
  }
  for (const key in frLocale) {
    expect(enLocale[key], `en missing ${key}`).toBeTruthy();
  }
});

test('context menu items match the locale key', async ({ page }) => {
  // The OL context menu ports items 0-3 of MapML.js plus Paste / Toggle
  // Controls; each item's label lives in a <span> next to its <kbd> hint.
  const items = [
    ['back', 'cmBack'],
    ['forward', 'cmForward'],
    ['reload', 'cmReload'],
    ['fullscreen', 'btnFullScreen'],
    ['paste', 'cmPasteLayer'],
    ['toggle-controls', 'cmToggleControls'],
    ['view-source', 'cmViewSource']
  ];
  for (const lang of LANGUAGES) {
    const locale = locales[lang];
    const v = viewer(page, lang);
    await v
      .locator('canvas')
      .first()
      .click({ button: 'right', position: { x: 100, y: 80 } });
    const menu = v.locator(
      '.mapml-contextmenu:not(.mapml-submenu):not(.mapml-layer-menu):not(.mapml-extent-menu)'
    );
    await expect(menu).toBeVisible();
    for (const [id, key] of items) {
      await expect(menu.locator(`button[data-id="${id}"]`)).toContainText(
        `${locale[key]} (`
      );
    }
    await page.keyboard.press('Escape');
  }
});

test('layer control button titles and opacity summaries match the locale key', async ({
  page
}) => {
  for (const lang of LANGUAGES) {
    const locale = locales[lang];
    const v = viewer(page, lang);
    // Buttons render eagerly (even while the settings panel is collapsed):
    // layer remove/settings first, then the nested extent's remove/settings.
    const removeBtns = v.locator('.mapml-layer-item-remove-control');
    const settingsBtns = v.locator('.mapml-layer-item-settings-control');
    await expect(removeBtns.nth(0)).toHaveAttribute('title', locale.lmRemoveLayer);
    await expect(settingsBtns.nth(0)).toHaveAttribute(
      'title',
      locale.lmLayerSettings
    );
    await expect(removeBtns.nth(1)).toHaveAttribute('title', locale.lmRemoveExtent);
    await expect(settingsBtns.nth(1)).toHaveAttribute(
      'title',
      locale.lmExtentSettings
    );

    const opacity = v.locator('.mapml-layer-item-opacity summary');
    await expect(opacity).toHaveText(locale.lcOpacity);
    const extentOpacity = v.locator('.mapml-layer-item-details summary');
    await expect(extentOpacity).toHaveText(locale.lcOpacity);
  }
});

test('top-left control button titles match the locale key', async ({ page }) => {
  for (const lang of LANGUAGES) {
    const locale = locales[lang];
    const v = viewer(page, lang);
    await expect(v.locator('.ol-zoom-in')).toHaveAttribute(
      'title',
      locale.btnZoomIn
    );
    await expect(v.locator('.ol-zoom-out')).toHaveAttribute(
      'title',
      locale.btnZoomOut
    );
    await expect(v.locator('.mapml-reload-button button')).toHaveAttribute(
      'title',
      locale.cmReload
    );
    await expect(v.locator('.mapml-fullscreen-button button')).toHaveAttribute(
      'title',
      locale.btnFullScreen
    );
  }
});

test('feature popup focus buttons match the locale key', async ({ page }) => {
  const names = [
    'kbdFocusMap',
    'kbdPrevFeature',
    'kbdNextFeature',
    'kbdFocusControls'
  ];
  for (const lang of LANGUAGES) {
    const locale = locales[lang];
    const v = viewer(page, lang);
    await page.evaluate(
      (id) => document.querySelector(`[data-testid="${id}"] map-feature`).click(),
      lang
    );
    const buttons = v.locator('.mapml-focus-buttons .mapml-popup-button');
    await expect(buttons).toHaveCount(names.length);
    for (let i = 0; i < names.length; i++) {
      await expect(buttons.nth(i)).toHaveAttribute('title', locale[names[i]]);
    }
    await v.locator('.mapml-popup-close-button').click();
  }
});

test('attribution keyboard-shortcuts dialog matches the locale key', async ({
  page
}) => {
  // The dialog is built when the attribution control is added, so its content
  // is queryable without opening it. Bold headings and list items reflect the
  // OL MapKeyboard handler (arrow pan + /- zoom, Shift 3x, Ctrl 0.25x).
  const bolded = ['kbdShortcuts', 'kbdMovement'];
  const listItems = [
    'kbdPanUp',
    'kbdPanDown',
    'kbdPanLeft',
    'kbdPanRight',
    'btnZoomIn',
    'btnZoomOut',
    'kbdPanIncrement',
    'kbdPanIncrement'
  ];
  for (const lang of LANGUAGES) {
    const locale = locales[lang];
    const dialog = viewer(page, lang).locator('.shortcuts-dialog');

    const bolds = dialog.locator('b');
    await expect(bolds).toHaveCount(bolded.length);
    for (let i = 0; i < bolded.length; i++) {
      await expect(bolds.nth(i)).toContainText(locale[bolded[i]]);
    }

    const items = dialog.locator('li');
    await expect(items).toHaveCount(listItems.length);
    for (let i = 0; i < listItems.length; i++) {
      await expect(items.nth(i)).toContainText(locale[listItems[i]]);
    }
  }
});
