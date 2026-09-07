import { expect, test } from '@playwright/test';

/**
 * Ported from MapML.js `test/e2e/api/domApi-HTMLLayerElement.test.js`. Verifies
 * the accessible-name rule for every `<map-layer>` permutation: a `<map-title>`
 * (inline or remote) sets a read-only name that `HTMLLayerElement.label` cannot
 * override; without one, the `label` attribute/setter is honoured. Authored as
 * static markup and asserting element state (`getName()`, the analog of
 * MapML.js `layer._layer.getName()`) per repo conventions.
 */

test.describe('HTMLLayerElement DOM API Tests', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/test/fixtures/domApi-HTMLLayerElement.html', {
      waitUntil: 'load'
    });
    // Wait for every layer (remote layers fetch + graft their content).
    await page.waitForFunction(async () => {
      const layers = [...document.querySelectorAll('map-layer')];
      if (layers.length < 4) return false;
      try {
        await Promise.all(layers.map((l) => l.whenReady?.()));
      } catch {
        return false;
      }
      return true;
    });
  });

  test('Setting HTMLLayerElement.label sets the layer name per spec', async ({
    page
  }) => {
    // Attempt to rename every layer, as the upstream fixture does once the
    // layers are ready.
    await page.evaluate(() => {
      document.querySelector('#remote-with-title').label =
        'Unforsettable in every way';
      document.querySelector('#remote-no-title').label = 'Bedtime For Bonzo';
      document.querySelector('#local-with-title').label = 'No dice, buddy!';
      document.querySelector('#local-no-title').label = 'Go ahead, make my day!';
    });

    // Remote <map-title>: name is author-controlled and unsettable.
    let remoteWithTitleLabel = await page.evaluate(
      () => document.querySelector('#remote-with-title').label
    );
    expect(remoteWithTitleLabel).toEqual(
      'MapML author-controlled name - unsettable'
    );
    let remoteWithTitleName = await page.evaluate(() =>
      document.querySelector('#remote-with-title').getName()
    );
    expect(remoteWithTitleName).toEqual(
      'MapML author-controlled name - unsettable'
    );

    // Remote, no <map-title>: name is settable via HTMLLayerElement.label.
    let remoteNoTitleLabel = await page.evaluate(
      () => document.querySelector('#remote-no-title').label
    );
    expect(remoteNoTitleLabel).toEqual('Bedtime For Bonzo');
    let remoteNoTitleName = await page.evaluate(() =>
      document.querySelector('#remote-no-title').getName()
    );
    expect(remoteNoTitleName).toEqual(remoteNoTitleLabel);

    // Local (inline) <map-title>: name is author-controlled and unsettable.
    let localWithTitleLabel = await page.evaluate(
      () => document.querySelector('#local-with-title').label
    );
    expect(localWithTitleLabel).toEqual(
      'Layer name set via local map-title element - unsettable via HTMLLayerElement.label'
    );
    let localWithTitleName = await page.evaluate(() =>
      document.querySelector('#local-with-title').getName()
    );
    expect(localWithTitleName).toEqual(localWithTitleLabel);

    // Local, no <map-title>: name is settable via HTMLLayerElement.label.
    let localNoTitleLabel = await page.evaluate(
      () => document.querySelector('#local-no-title').label
    );
    expect(localNoTitleLabel).toEqual('Go ahead, make my day!');
    let localNoTitleName = await page.evaluate(() =>
      document.querySelector('#local-no-title').getName()
    );
    expect(localNoTitleName).toEqual(localNoTitleLabel);
  });

  test('the layer control shows the author-controlled titles, not the label attribute', async ({
    page
  }) => {
    const names = await page.evaluate(() =>
      [
        ...document
          .querySelector('mapml-viewer')
          .shadowRoot.querySelectorAll('.mapml-layer-item-name')
      ].map((el) => el.textContent)
    );
    expect(names).toContain('MapML author-controlled name - unsettable');
    expect(names).toContain(
      'Layer name set via local map-title element - unsettable via HTMLLayerElement.label'
    );
    expect(names).not.toContain('This should not appear in layer control');
  });
});
