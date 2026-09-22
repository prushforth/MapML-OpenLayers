import { expect, test } from '@playwright/test';

/**
 * `<map-link rel="legend">` slice. A layer's legend link turns the layer
 * control's name into an anchor to the legend resource. Ported from MapML.js
 * (MapLayer.js `parseLicenseAndLegend` + createLayerControlForLayer.js), with
 * the `javascript:` regression from upstream's map-link-security suite.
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
  await page.goto('/test/fixtures/legend.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(
      document
        .querySelector('mapml-viewer')
        ?.shadowRoot?.querySelector('.mapml-layer-control')
    )
  );
});

const nameOf = (page, testid) =>
  page
    .locator(`fieldset.mapml-layer-item:has-text("${testid}")`)
    .locator('.mapml-layer-item-name');

test('an inline legend link renders the layer name as an anchor', async ({
  page
}) => {
  const link = nameOf(page, 'Legend layer').locator('a');
  await expect(link).toHaveText('Legend layer');
  await expect(link).toHaveAttribute('href', 'https://example.test/legend.png');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(link).toHaveAttribute('draggable', 'false');
});

test('a layer without a legend link renders its name as plain text', async ({
  page
}) => {
  const name = nameOf(page, 'Plain layer');
  await expect(name).toHaveText('Plain layer');
  await expect(name.locator('a')).toHaveCount(0);
});

test('legendLinks exposes the parsed link on the element', async ({ page }) => {
  const legendLinks = await page.evaluate(
    () =>
      document.querySelector('map-layer[data-testid="legend"]').legendLinks[0]
  );
  expect(legendLinks).toEqual({
    type: 'application/octet-stream',
    href: 'https://example.test/legend.png',
    rel: 'legend',
    lang: null,
    hreflang: null,
    sizes: null
  });
});

test('a remote layer picks up the legend link from its fetched document', async ({
  page
}) => {
  const link = nameOf(page, 'Remote doc').locator('a');
  await expect(link).toHaveText('Remote doc');
  await expect(link).toHaveAttribute(
    'href',
    'https://example.test/remote-legend.png'
  );
});

test('a javascript: legend href is dropped and never reaches the control', async ({
  page
}) => {
  const legendUrl = await page.evaluate(
    () =>
      document.querySelector('map-layer[data-testid="js-legend"]')._legendUrl
  );
  expect(legendUrl).toBeFalsy();
  await expect(nameOf(page, 'JS legend')).toHaveText('JS legend');
  const unsafeAnchors = await page.evaluate(
    () =>
      document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelectorAll('a[href^="javascript:" i]').length
  );
  expect(unsafeAnchors).toBe(0);
  expect(await page.evaluate(() => window.__pwn)).toBe(0);
});
