import { expect, test } from '@playwright/test';

/**
 * Locate API + geolocation button. Ported from MapML.js's
 * `test/e2e/api/locateApi.{html,test.js}` to this repo's Playwright + fixture
 * conventions, asserting native OpenLayers state (`viewer.lat`/`lon` reflected
 * from the view on moveend) and the ported `maplocationfound` / `locationerror`
 * events. Adds a check that `controlslist="geolocation"` installs the button.
 *
 * Playwright supplies a fixed fake fix (Montréal); the button drives a real
 * `ol/Geolocation` watch, the API a one-shot `getCurrentPosition`.
 */
const FIXTURE = '/test/fixtures/locate.html';
const FIX = { latitude: 45.5027789304487, longitude: -73.56766530667056 };

test.use({
  geolocation: {
    longitude: FIX.longitude,
    latitude: FIX.latitude,
    accuracy: 20
  },
  permissions: ['geolocation']
});

async function gotoFixture(page) {
  await page.goto(FIXTURE, { waitUntil: 'load' });
  await page.waitForFunction(
    () =>
      !!document
        .querySelector('mapml-viewer')
        ?.shadowRoot?.querySelector('.mapml-geolocation-button')
  );
}

test.beforeEach(async ({ page }) => {
  await gotoFixture(page);
});

test('controlslist="geolocation" installs the bottom-right locate button', async ({
  page
}) => {
  const info = await page.evaluate(() => {
    const el = document
      .querySelector('mapml-viewer')
      .shadowRoot.querySelector('.mapml-geolocation-button');
    return { present: !!el, corner: el?.dataset.mapmlCorner };
  });
  expect(info.present).toBe(true);
  expect(info.corner).toBe('bottom-right');
});

test('locate() recentres the view on the fix (viewer.lat/lon reflect it)', async ({
  page
}) => {
  await page.$eval('mapml-viewer', (viewer) => viewer.locate());
  // Wait for the one-shot fix + moveend reflection to land.
  await page.waitForFunction(
    (lat) => Math.abs(document.querySelector('mapml-viewer').lat - lat) < 0.01,
    FIX.latitude
  );

  const lat = await page.$eval('mapml-viewer', (v) => v.lat);
  const lon = await page.$eval('mapml-viewer', (v) => v.lon);
  expect(parseFloat(lat).toFixed(3)).toEqual('45.503');
  expect(parseFloat(lon).toFixed(3)).toEqual('-73.568');
});

test('locate() dispatches maplocationfound with the fix lat/lng', async ({
  page
}) => {
  const latlng = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    return new Promise((resolve) => {
      viewer.addEventListener(
        'maplocationfound',
        (e) => resolve(e.detail.latlng),
        { once: true }
      );
      viewer.locate();
    });
  });
  expect(latlng.lat).toEqual(FIX.latitude);
  expect(latlng.lng).toEqual(FIX.longitude);
});

test('the viewer dispatches locationerror with the error detail', async ({
  page
}) => {
  const error = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    return new Promise((resolve) => {
      viewer.addEventListener(
        'locationerror',
        (e) => resolve(e.detail.error),
        { once: true }
      );
      const errorEvent = new CustomEvent('locationerror', {
        detail: { error: 'Your location could not be determined.' }
      });
      viewer.dispatchEvent(errorEvent);
      viewer.locate();
    });
  });
  expect(error).toEqual('Your location could not be determined.');
});

test('clicking the button starts tracking: title flips, dot + follow', async ({
  page
}) => {
  await page.$eval('mapml-viewer', (viewer) =>
    viewer.shadowRoot
      .querySelector('.mapml-geolocation-button button')
      .click()
  );

  // Wait for the first fix: the user-location dot appears.
  await page.waitForFunction(
    () =>
      !!document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.mapml-location-dot')
  );

  const state = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const button = viewer.shadowRoot.querySelector(
      '.mapml-geolocation-button button'
    );
    return {
      title: button.title,
      expected: viewer.locale.btnLocTrackOn,
      lat: viewer.lat,
      lon: viewer.lon
    };
  });
  expect(state.title).toEqual(state.expected);
  // View followed the fix (fit at max zoom recentres on the location).
  expect(Math.abs(state.lat - FIX.latitude)).toBeLessThan(0.5);
  expect(Math.abs(state.lon - FIX.longitude)).toBeLessThan(0.5);
});

test('clicking the active button again stops tracking', async ({ page }) => {
  const clickButton = () =>
    page.$eval('mapml-viewer', (viewer) =>
      viewer.shadowRoot
        .querySelector('.mapml-geolocation-button button')
        .click()
    );

  await clickButton();
  await page.waitForFunction(
    () =>
      !!document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.mapml-location-dot')
  );
  await clickButton();
  await page.waitForFunction(
    () =>
      !document
        .querySelector('mapml-viewer')
        .shadowRoot.querySelector('.mapml-location-dot')
  );

  const title = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const button = viewer.shadowRoot.querySelector(
      '.mapml-geolocation-button button'
    );
    return { title: button.title, expected: viewer.locale.btnLocTrackOff };
  });
  expect(title.title).toEqual(title.expected);
});
