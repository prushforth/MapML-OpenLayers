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
  const link = page.locator('.ol-attribution a');
  await expect(link).toHaveText('© Example contributors');
  await expect(link).toHaveAttribute('href', 'https://example.test/copyright');
  await expect(link).toHaveAttribute('target', '_blank');
});
