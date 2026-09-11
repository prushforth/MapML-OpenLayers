import { expect, test } from '@playwright/test';

/**
 * i18n slice — locale wiring ported from MapML.js (DefaultMapOptions.js +
 * GlobalM.js `M.options` + the viewer's `_setLocale`). UI strings are
 * generated at build time from the `mapml-extension` devDependency via the
 * `generated-locale` virtual module (see load-locales.js); nothing is
 * vendored. Resolution follows `:lang()`: a viewer matching `:lang(fr)` gets
 * the French bundle, `:lang(en)` the English bundle, anything else falls back
 * to `M.options.locale` (the browser-picked default).
 */

const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const localeOf = (page, id) =>
  page.evaluate((id) => document.getElementById(id).locale, id);

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/i18n.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.getElementById('browser')?.map)
  );
});

test('M.options exposes the ported locale model', async ({ page }) => {
  const shape = await page.evaluate(() => {
    const o = window.M.options;
    return {
      hasLocale: typeof o.locale?.cmBack === 'string',
      hasLocaleEn: o.localeEn?.cmBack === 'Back',
      hasLocaleFr: o.localeFr?.cmBack === 'Retour',
      defaultExtCoor: o.defaultExtCoor,
      defaultLocCoor: o.defaultLocCoor,
      // localeEn is a deep copy, not the same object as the default locale.
      enIsCopy: o.localeEn !== o.locale
    };
  });
  expect(shape).toEqual({
    hasLocale: true,
    hasLocaleEn: true,
    hasLocaleFr: true,
    defaultExtCoor: 'pcrs',
    defaultLocCoor: 'gcrs',
    enIsCopy: true
  });
});

test('viewer inheriting :lang(fr) resolves the French bundle', async ({
  page
}) => {
  const locale = await localeOf(page, 'fr');
  expect(locale.cmBack).toBe('Retour');
  expect(locale.lmRemoveLayer).toBe('Supprimer la couche');
});

test('viewer with lang="en" resolves the English bundle', async ({ page }) => {
  const locale = await localeOf(page, 'en');
  expect(locale.cmBack).toBe('Back');
  expect(locale.lmRemoveLayer).toBe('Remove Layer');
});

test('viewer with lang="browser-language" falls back to M.options.locale', async ({
  page
}) => {
  const isDefault = await page.evaluate(
    () => document.getElementById('browser').locale === window.M.options.locale
  );
  expect(isDefault).toBe(true);
});

test('French viewer renders localized chrome', async ({ page }) => {
  // Layer-control settings button (title) reflects the French bundle.
  const settingsTitle = await page
    .locator('#fr')
    .locator('.mapml-layer-item-settings-control')
    .first()
    .getAttribute('title');
  expect(settingsTitle).toBe('Paramètres de la couche');

  // Context menu items are French too.
  const canvas = page.locator('#fr canvas').first();
  await canvas.click({ button: 'right', position: { x: 120, y: 120 } });
  const menu = page
    .locator('#fr')
    .locator(
      '.mapml-contextmenu:not(.mapml-submenu):not(.mapml-layer-menu):not(.mapml-extent-menu)'
    );
  await expect(menu).toBeVisible();
  await expect(menu.locator('button[data-id="back"]')).toContainText('Retour');
  await expect(menu.locator('button[data-id="reload"]')).toContainText(
    'Rechargez'
  );
});

test('French viewer localizes the attribution control', async ({ page }) => {
  const control = page.locator('#fr').locator('.ol-attribution');
  await expect(control).toHaveAttribute(
    'aria-label',
    'Attribution des données cartographiques'
  );
  // The toggle button tooltip is localized (not OL's default 'Attributions').
  await expect(control.locator('> button')).toHaveAttribute(
    'title',
    'Attribution des données cartographiques'
  );
  await expect(
    page.locator('#fr').locator('.ol-attribution .shortcuts-button')
  ).toHaveText('Raccourcis clavier');
});
