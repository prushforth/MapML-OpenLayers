import { expect, test } from '@playwright/test';

/**
 * Attribution slice. MapML conveys attribution through
 * `<map-link rel="license">` (per the `<map-link>` spec) rather than a
 * non-spec `attribution=` attribute. The link's `title`/`href` become an
 * HTML anchor fed to the OpenLayers attribution control.
 */

// 1×1 transparent PNG so tile requests never hit the network.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/attribution.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(
      document
        .querySelector('mapml-viewer')
        ?.shadowRoot?.querySelector('.ol-attribution')
    )
  );
});

test('renders the license link in the attribution control', async ({
  page
}) => {
  const link = page.locator(
    '.ol-attribution a[href="https://example.test/copyright"]'
  );
  await expect(link).toHaveText('© Example contributors');
  await expect(link).toHaveAttribute('target', '_blank');
});

test('prepends the fixed Maps for HTML Community Group attribution', async ({
  page
}) => {
  const cgLink = page.locator(
    '.ol-attribution a[href="https://www.w3.org/community/maps4html/"]'
  );
  await expect(cgLink).toHaveText('Maps for HTML Community Group');
  // The shortcuts button is left-most; the CG prefix is the first anchor,
  // ahead of the source license.
  const firstAnchor = page.locator('.ol-attribution ul li a').first();
  await expect(firstAnchor).toHaveAttribute(
    'href',
    'https://www.w3.org/community/maps4html/'
  );
});

test('includes the permanent OpenLayers link with its logo', async ({
  page
}) => {
  const olLink = page.locator(
    '.ol-attribution a[href="https://openlayers.org/"]'
  );
  await expect(olLink).toHaveText('OpenLayers');
  await expect(olLink).toHaveAttribute('target', '_blank');
  await expect(olLink.locator('img.mapml-ol-logo')).toHaveCount(1);
  // OpenLayers sits between the CG prefix and the source license.
  const items = page.locator('.ol-attribution ul li a');
  await expect(items.nth(1)).toHaveAttribute('href', 'https://openlayers.org/');
});

test('collapses to a circular disclosure button', async ({ page }) => {
  await expect(page.locator('.ol-attribution')).toHaveClass(/ol-collapsed/);
  await expect(page.locator('.ol-attribution > button')).toBeVisible();
});

test('exposes a localized aria-label and role on the control', async ({
  page
}) => {
  const control = page.locator('.ol-attribution');
  await expect(control).toHaveAttribute('aria-label', 'Map data attribution');
  await expect(control).toHaveAttribute('role', 'group');
  // The toggle button's tooltip/aria-label are localized too (OL defaults
  // both to 'Attributions').
  const button = control.locator('> button');
  await expect(button).toHaveAttribute('title', 'Map data attribution');
  await expect(button).toHaveAttribute('aria-label', 'Map data attribution');
});

test('the keyboard-shortcuts button is left-most and opens the dialog', async ({
  page
}) => {
  // The shortcuts button is the very first attribution entry.
  const firstItem = page.locator('.ol-attribution ul li').first();
  await expect(firstItem.locator('.shortcuts-button')).toHaveText(
    'Keyboard shortcuts'
  );

  // Expand the control, then activate the button to open the modal dialog.
  await page.locator('.ol-attribution > button').click();
  await page.locator('.ol-attribution .shortcuts-button').click();
  const isOpen = await page.evaluate(
    () =>
      document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.shortcuts-dialog').open
  );
  expect(isOpen).toBe(true);
});
