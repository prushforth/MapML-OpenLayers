import { expect, test } from '@playwright/test';

/**
 * `<map-caption>` slice. The first `<map-caption>` descendant of a viewer
 * contributes an `aria-label` on the viewer host so assistive technology has a
 * name for the interactive map region. A MutationObserver keeps the label in
 * sync with the caption's textContent, but an author-supplied `aria-label` is
 * never overwritten.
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
  await page.goto('/test/fixtures/map-caption.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.shadowRoot)
  );
});

test('sets the viewer aria-label from the caption textContent', async ({
  page
}) => {
  const viewer = page.locator('mapml-viewer');
  await expect(viewer).toHaveAttribute('aria-label', 'My map caption');
});

test('updates the aria-label when the caption text changes', async ({
  page
}) => {
  await page.evaluate(() => {
    document.querySelector('map-caption').textContent = 'A new caption';
  });
  const viewer = page.locator('mapml-viewer');
  await expect(viewer).toHaveAttribute('aria-label', 'A new caption');
});

test('only the first map-caption manages the aria-label', async ({ page }) => {
  await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const second = document.createElement('map-caption');
    second.textContent = 'Second caption';
    viewer.appendChild(second);
  });
  // Give the second caption's connectedCallback (setTimeout 0) a chance to run.
  await page.waitForTimeout(50);
  const viewer = page.locator('mapml-viewer');
  await expect(viewer).toHaveAttribute('aria-label', 'My map caption');
});

test('does not overwrite an author-supplied aria-label', async ({ page }) => {
  await page.goto('/test/fixtures/map-caption-author-label.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.shadowRoot)
  );
  await page.waitForTimeout(50);
  const viewer = page.locator('mapml-viewer');
  await expect(viewer).toHaveAttribute('aria-label', 'Author label');
});
