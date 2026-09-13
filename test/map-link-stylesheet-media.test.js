import { expect, test } from '@playwright/test';

/**
 * `<map-link rel="stylesheet" media>` — a media-gated stylesheet link toggles
 * its `disabled` state, which must add/remove the author CSS *and* re-resolve
 * every feature's style. Leaflet restyles the SVG feature DOM for free when the
 * <link> goes; the canvas port has to re-run the getComputedStyle probe, so
 * this exercises `_disableLink`/`_enableLink` on the stylesheet branch.
 *
 * Ported from MapML.js test/e2e/elements/map-link/map-link-stylesheet-media.\
 * {html,test.js}, asserting the resolved ol/Style stroke colour instead of a
 * screenshot.
 *
 * Fixture: test/fixtures/map-link-stylesheet-media.html (red.css -> red line).
 */

const RED = 'rgb(255, 0, 0)';
const DEFAULT_BLUE = 'rgb(51, 136, 255)';

const strokeColor = (page) =>
  page.evaluate(() => {
    const layer = document.querySelector('#styled-layer');
    const feat = layer._mapmlvectors.getSource().getFeatures()[0];
    return feat.getStyle()?.getStroke()?.getColor() ?? null;
  });

const expectStroke = (page, color) =>
  expect.poll(() => strokeColor(page)).toBe(color);

const setMedia = (page, value) =>
  page.evaluate((v) => {
    document.querySelector('map-link[data-testid="stylesheet-link"]').media = v;
  }, value);

const setDisabled = (page, value) =>
  page.evaluate((v) => {
    document.querySelector('map-link[data-testid="stylesheet-link"]').disabled =
      v;
  }, value);

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/map-link-stylesheet-media.html', {
    waitUntil: 'load'
  });
  await page.waitForFunction(() => {
    const layer = document.querySelector('#styled-layer');
    return layer?._mapmlvectors?.getSource().getFeatures().length === 1;
  });
  await expectStroke(page, RED);
});

test('a link disabled by a media query removes its styles', async ({ page }) => {
  await setMedia(page, '(14 < map-zoom <= 18)');
  await expect(page.getByTestId('stylesheet-link')).toHaveAttribute(
    'disabled',
    ''
  );
  await expectStroke(page, DEFAULT_BLUE);
});

test('removing the media attribute re-applies the styles', async ({ page }) => {
  await setMedia(page, '(14 < map-zoom <= 18)');
  await expectStroke(page, DEFAULT_BLUE);
  await page.evaluate(() =>
    document
      .querySelector('map-link[data-testid="stylesheet-link"]')
      .removeAttribute('media')
  );
  await expectStroke(page, RED);
});

test('the disabled attribute removes and restores the styles', async ({
  page
}) => {
  await setDisabled(page, true);
  await expectStroke(page, DEFAULT_BLUE);
  await setDisabled(page, false);
  await expectStroke(page, RED);
});

test('removing disabled re-applies the styles even while a non-matching media query is present', async ({
  page
}) => {
  await setDisabled(page, true);
  await expectStroke(page, DEFAULT_BLUE);
  await setMedia(page, '(14 < map-zoom <= 18)');
  await expectStroke(page, DEFAULT_BLUE);
  // disabled and media compete for the same attribute: the last write wins.
  await setDisabled(page, false);
  await expectStroke(page, RED);
});
