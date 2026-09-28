import { expect, test } from '@playwright/test';

/**
 * The `static` attribute + `controlslist="static"` lock button. Ports MapML.js
 * `staticAttribute.test.js` and `staticControl.test.js`. Setting `static`
 * freezes map interaction (all OL interactions deactivated + the zoom control
 * buttons disabled); the opt-in top-right lock button toggles it and reflects
 * the state via `aria-pressed`.
 */
const FIXTURE = '/test/fixtures/static.html';

async function gotoFixture(page) {
  await page.goto(FIXTURE, { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
}

function interactionsActive(page) {
  return page.evaluate(() =>
    document
      .querySelector('mapml-viewer')
      .map.getInteractions()
      .getArray()
      .map((i) => i.getActive())
  );
}

function zoomButtonsDisabled(page) {
  return page.evaluate(() => {
    const shadow = document.querySelector('mapml-viewer').shadowRoot;
    return [...shadow.querySelectorAll('.ol-zoom button')].map(
      (b) => b.disabled
    );
  });
}

// The greyed-out look Leaflet gets from `.leaflet-disabled`; without it the
// frozen zoom buttons are indistinguishable from live ones.
function zoomButtonColors(page) {
  return page.evaluate(() => {
    const shadow = document.querySelector('mapml-viewer').shadowRoot;
    return [...shadow.querySelectorAll('.ol-zoom button')].map((b) => {
      const style = getComputedStyle(b);
      return [
        b.getAttribute('aria-disabled'),
        style.color,
        style.backgroundColor
      ];
    });
  });
}

test.beforeEach(async ({ page }) => {
  await gotoFixture(page);
});

test('setting the static attribute freezes interaction and disables zoom', async ({
  page
}) => {
  await page.evaluate(
    () => (document.querySelector('mapml-viewer').static = true)
  );

  const isStatic = await page.evaluate(() =>
    document.querySelector('mapml-viewer').hasAttribute('static')
  );
  expect(isStatic).toBe(true);

  const active = await interactionsActive(page);
  expect(active.length).toBeGreaterThan(0);
  expect(active.every((a) => a === false)).toBe(true);

  const disabled = await zoomButtonsDisabled(page);
  expect(disabled.length).toBe(2);
  expect(disabled.every((d) => d === true)).toBe(true);

  expect(await zoomButtonColors(page)).toEqual([
    ['true', 'rgb(187, 187, 187)', 'rgb(244, 244, 244)'],
    ['true', 'rgb(187, 187, 187)', 'rgb(244, 244, 244)']
  ]);
});

test('removing the static attribute thaws interaction and enables zoom', async ({
  page
}) => {
  await page.evaluate(
    () => (document.querySelector('mapml-viewer').static = true)
  );
  await page.evaluate(
    () => (document.querySelector('mapml-viewer').static = false)
  );

  const isStatic = await page.evaluate(() =>
    document.querySelector('mapml-viewer').hasAttribute('static')
  );
  expect(isStatic).toBe(false);

  const active = await interactionsActive(page);
  expect(active.every((a) => a === true)).toBe(true);

  const disabled = await zoomButtonsDisabled(page);
  expect(disabled.every((d) => d === false)).toBe(true);

  expect(await zoomButtonColors(page)).toEqual([
    ['false', 'rgb(51, 51, 51)', 'rgb(255, 255, 255)'],
    ['false', 'rgb(51, 51, 51)', 'rgb(255, 255, 255)']
  ]);
});

test('the static button installs with the token and is removed without it', async ({
  page
}) => {
  const present = await page.evaluate(() =>
    Boolean(
      document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.mapml-static-button')
    )
  );
  expect(present).toBe(true);

  await page.evaluate(
    () => (document.querySelector('mapml-viewer').controlsList = '')
  );
  const gone = await page.evaluate(
    () =>
      !document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.mapml-static-button')
  );
  expect(gone).toBe(true);
});

test('clicking the button toggles the static attribute and interaction', async ({
  page
}) => {
  const button = page
    .locator('mapml-viewer')
    .locator('.mapml-static-button button');

  expect(
    await page.evaluate(() =>
      document.querySelector('mapml-viewer').hasAttribute('static')
    )
  ).toBe(false);

  await button.click();

  expect(
    await page.evaluate(() =>
      document.querySelector('mapml-viewer').hasAttribute('static')
    )
  ).toBe(true);
  expect((await interactionsActive(page)).every((a) => a === false)).toBe(true);
  expect(await button.getAttribute('aria-pressed')).toBe('true');

  await button.click();

  expect(
    await page.evaluate(() =>
      document.querySelector('mapml-viewer').hasAttribute('static')
    )
  ).toBe(false);
  expect((await interactionsActive(page)).every((a) => a === true)).toBe(true);
  expect(await button.getAttribute('aria-pressed')).toBe('false');
});

test('the button pressed state reflects programmatic attribute changes', async ({
  page
}) => {
  const button = page
    .locator('mapml-viewer')
    .locator('.mapml-static-button button');
  expect(await button.getAttribute('aria-pressed')).toBe('false');

  await page.evaluate(
    () => (document.querySelector('mapml-viewer').static = true)
  );
  expect(await button.getAttribute('aria-pressed')).toBe('true');

  await page.evaluate(
    () => (document.querySelector('mapml-viewer').static = false)
  );
  expect(await button.getAttribute('aria-pressed')).toBe('false');
});

test('static stacks above feature-index without overlap when both are enabled', async ({
  page
}) => {
  // Order matches MapML-MapLibre's top-right stack: layer control, static,
  // feature-index. Cross-port tests can rely on this relative order.
  await page.evaluate(
    () =>
      (document.querySelector('mapml-viewer').controlsList =
        'static featureindex')
  );

  const boxes = await page.evaluate(() => {
    const shadow = document.querySelector('mapml-viewer').shadowRoot;
    const rect = (sel) => {
      const el = shadow.querySelector(sel);
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    };
    return {
      layer: rect('.mapml-layer-control'),
      static: rect('.mapml-static-button'),
      index: rect('.mapml-feature-index-button')
    };
  });

  // Vertical order: layer control, then static, then feature-index.
  expect(boxes.layer.top).toBeLessThan(boxes.static.top);
  expect(boxes.static.top).toBeLessThan(boxes.index.top);
  // No overlap between the stacked controls.
  expect(boxes.static.top).toBeGreaterThanOrEqual(boxes.layer.bottom - 0.5);
  expect(boxes.index.top).toBeGreaterThanOrEqual(boxes.static.bottom - 0.5);
});
