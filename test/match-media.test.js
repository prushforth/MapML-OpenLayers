import { expect, test, chromium } from '@playwright/test';

/**
 * Phase 12 `viewer.matchMedia(query)` API. Ported from MapML.js's
 * `test/e2e/api/matchMedia/` suite (`prefers-color-scheme.test.js`,
 * `prefers-lang.test.js`, `map-zoom.test.js`, `map-projection.test.js`,
 * `map-bounding-box.test.js`, and the `combined-matchMedia.test.js` compound
 * query), following the MapML-MapLibre port's style of driving the API directly
 * via `viewer.matchMedia(query).matches` in `page.evaluate` and asserting
 * native OpenLayers/DOM state.
 *
 * The `media=` attribute (which wires onto `<map-layer>` / `<map-link>` /
 * `<map-style>` visibility) is covered by map-layer-media.test.js,
 * map-link-media.test.js and map-style-media.test.js; these specs exercise the
 * matcher API and its live `change` events only.
 *
 * Fixture: test/fixtures/match-media.html.
 */

// 1×1 transparent PNG so tile requests never hit the network.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const FIXTURE = '/test/fixtures/match-media.html';

async function gotoFixture(page) {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto(FIXTURE, { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(document.querySelector('mapml-viewer')?.map)
  );
  // `matchMedia`'s bbox features read `viewer.extent`; wait for it to populate
  // (available once the view has a rendered size).
  await page.waitForFunction(
    () => document.querySelector('mapml-viewer')?.extent !== null
  );
}

test.describe('viewer.matchMedia — prefers-color-scheme', () => {
  test('matches "light" when the emulated color scheme is light', async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await gotoFixture(page);
    const result = await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer');
      return {
        light: v.matchMedia('(prefers-color-scheme: light)').matches,
        dark: v.matchMedia('(prefers-color-scheme: dark)').matches
      };
    });
    expect(result).toEqual({ light: true, dark: false });
  });

  test('matches "dark" when the emulated color scheme is dark', async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await gotoFixture(page);
    const result = await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer');
      return {
        light: v.matchMedia('(prefers-color-scheme: light)').matches,
        dark: v.matchMedia('(prefers-color-scheme: dark)').matches
      };
    });
    expect(result).toEqual({ light: false, dark: true });
  });

  test('fires change when the emulated color scheme flips', async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await gotoFixture(page);
    await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer');
      const mql = v.matchMedia('(prefers-color-scheme: dark)');
      const state = { count: 0, matches: mql.matches };
      mql.addEventListener('change', () => {
        state.count += 1;
        state.matches = mql.matches;
      });
      window.__colorSchemeState = state;
    });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(() => window.__colorSchemeState?.count === 1);
    const state = await page.evaluate(() => window.__colorSchemeState);
    expect(state).toEqual({ count: 1, matches: true });
  });
});

test.describe('viewer.matchMedia — prefers-lang', () => {
  test('matches (prefers-lang: en) when the browser locale is en-CA', async () => {
    const browser = await chromium.launch();
    const context = await browser.newContext({
      locale: 'en-CA',
      baseURL: 'http://localhost:5173'
    });
    const page = await context.newPage();
    await gotoFixture(page);
    const result = await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer');
      return {
        en: v.matchMedia('(prefers-lang: en)').matches,
        fr: v.matchMedia('(prefers-lang: fr)').matches
      };
    });
    expect(result).toEqual({ en: true, fr: false });
    await context.close();
    await browser.close();
  });

  test('matches (prefers-lang: fr) when the browser locale is fr-CA', async () => {
    const browser = await chromium.launch();
    const context = await browser.newContext({
      locale: 'fr-CA',
      baseURL: 'http://localhost:5173'
    });
    const page = await context.newPage();
    await gotoFixture(page);
    const result = await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer');
      return {
        en: v.matchMedia('(prefers-lang: en)').matches,
        fr: v.matchMedia('(prefers-lang: fr)').matches
      };
    });
    expect(result).toEqual({ en: false, fr: true });
    await context.close();
    await browser.close();
  });
});

test.describe('viewer.matchMedia — map-zoom', () => {
  test('exposes the current integer zoom via (map-zoom: N)', async ({
    page
  }) => {
    await gotoFixture(page);
    const result = await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer');
      return {
        at14: v.matchMedia('(map-zoom: 14)').matches,
        at13: v.matchMedia('(map-zoom: 13)').matches,
        lessThan15: v.matchMedia('(map-zoom < 15)').matches,
        greaterThan10: v.matchMedia('(map-zoom > 10)').matches
      };
    });
    expect(result).toEqual({
      at14: true,
      at13: false,
      lessThan15: true,
      greaterThan10: true
    });
  });

  test('re-evaluates on programmatic zoomTo and fires change', async ({
    page
  }) => {
    await gotoFixture(page);
    await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer');
      const mql = v.matchMedia('(map-zoom < 15)');
      const state = { count: 0, matches: mql.matches };
      mql.addEventListener('change', () => {
        state.count += 1;
        state.matches = mql.matches;
      });
      window.__zoomState = state;
    });
    await page.evaluate(() => {
      document.querySelector('mapml-viewer').zoomTo(45.406314, -75.6883335, 18);
    });
    await page.waitForFunction(() => window.__zoomState?.matches === false);
    const state = await page.evaluate(() => window.__zoomState);
    expect(state.matches).toBe(false);
    expect(state.count).toBeGreaterThanOrEqual(1);
  });

  test('dispatches a zoomend DOM event when the integer zoom changes', async ({
    page
  }) => {
    await gotoFixture(page);
    await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer');
      const state = { zoomends: 0, moveends: 0 };
      v.addEventListener('zoomend', () => {
        state.zoomends += 1;
      });
      v.addEventListener('map-moveend', () => {
        state.moveends += 1;
      });
      window.__zoomEndState = state;
    });
    // A zoom change fires zoomend (the event dynamic-styling experiments and
    // MapML.js's `zoomend` re-dispatch rely on).
    await page.evaluate(() => {
      document.querySelector('mapml-viewer').zoomTo(45.406314, -75.6883335, 16);
    });
    await page.waitForFunction(() => window.__zoomEndState?.zoomends >= 1);
    const afterZoom = await page.evaluate(() => window.__zoomEndState.moveends);
    // A pure pan (no zoom change) fires map-moveend but must NOT fire zoomend.
    await page.evaluate(() => {
      document.querySelector('mapml-viewer').zoomTo(45.5, -75.6, 16);
    });
    await page.waitForFunction(
      (prev) => window.__zoomEndState?.moveends > prev,
      afterZoom
    );
    const zoomends = await page.evaluate(() => window.__zoomEndState.zoomends);
    expect(zoomends).toBe(1);
  });
});



test.describe('viewer.matchMedia — map-projection', () => {
  test('exposes the current projection and re-evaluates on change', async ({
    page
  }) => {
    await gotoFixture(page);
    // Add a second <map-layer> so the map has more than one layer: live
    // projection switching (Path B) auto-adopts a LONE mismatched layer's own
    // CRS (reverting the map), so a single-layer fixture would flip straight
    // back to OSMTILE. With two layers the switch to CBMTILE sticks (the
    // OSMTILE layer just becomes disabled), mirroring the real map-projection
    // experiment.
    await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer');
      const second = document.createElement('map-layer');
      second.setAttribute('label', 'second');
      v.appendChild(second);
    });
    await page.locator('mapml-viewer').evaluate((m) => m.whenLayersReady());
    await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer');
      const mql = v.matchMedia('(map-projection: osmtile)');
      const state = { initial: mql.matches, matches: mql.matches };
      mql.addEventListener('change', () => {
        state.matches = mql.matches;
      });
      window.__projState = state;
    });
    const initial = await page.evaluate(() => window.__projState.initial);
    expect(initial).toBe(true);

    // Flip the projection attribute; the map re-renders in the new CRS and the
    // matcher must observe the `map-projectionchange` event and flip.
    await page.evaluate(() => {
      document.querySelector('mapml-viewer').setAttribute('projection', 'CBMTILE');
    });
    await page.waitForFunction(() => window.__projState?.matches === false);
    const state = await page.evaluate(() => window.__projState);
    expect(state.matches).toBe(false);
  });
});

test.describe('viewer.matchMedia — bounding-box features', () => {
  test('re-evaluates a bbox-overlap query as the viewer pans', async ({
    page
  }) => {
    await gotoFixture(page);
    await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer');
      const e = v.extent;
      const tlE = Math.trunc(e.topLeft.pcrs.horizontal);
      const tlN = Math.trunc(e.topLeft.pcrs.vertical);
      const brE = Math.trunc(e.bottomRight.pcrs.horizontal);
      const brN = Math.trunc(e.bottomRight.pcrs.vertical);
      // Standard bbox-overlap using the initial view's own corners as the
      // query bbox, so the initial matchMedia call returns true:
      //   (xminm < xmaxq) and (xmaxm > xminq) and
      //   (yminm < ymaxq) and (ymaxm > yminq)
      const query =
        `(map-top-left-easting < ${brE}) and ` +
        `(map-bottom-right-easting > ${tlE}) and ` +
        `(map-bottom-right-northing < ${tlN}) and ` +
        `(map-top-left-northing > ${brN})`;
      const mql = v.matchMedia(query);
      const state = { initialMatches: mql.matches, matches: mql.matches };
      mql.addEventListener('change', () => {
        state.matches = mql.matches;
      });
      window.__bboxState = state;
    });

    const initial = await page.evaluate(
      () => window.__bboxState.initialMatches
    );
    expect(initial).toBe(true);

    // Pan far away so the view no longer overlaps the recorded bbox.
    await page.evaluate(() => {
      document.querySelector('mapml-viewer').zoomTo(0, 0, 13);
    });
    await page.waitForFunction(() => window.__bboxState?.matches === false);

    // Pan back — should re-match.
    await page.evaluate(() => {
      document.querySelector('mapml-viewer').zoomTo(45.406314, -75.6883335, 14);
    });
    await page.waitForFunction(() => window.__bboxState?.matches === true);
  });
});

test.describe('viewer.matchMedia — compound queries', () => {
  test('composes color-scheme + projection + zoom + bbox in one query', async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await gotoFixture(page);
    const initial = await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer');
      const e = v.extent;
      const tlE = Math.trunc(e.topLeft.pcrs.horizontal);
      const tlN = Math.trunc(e.topLeft.pcrs.vertical);
      const brE = Math.trunc(e.bottomRight.pcrs.horizontal);
      const brN = Math.trunc(e.bottomRight.pcrs.vertical);
      const query =
        `(not (prefers-color-scheme: dark)) and ` +
        `(map-projection: osmtile) and (map-zoom < 15) and ` +
        `(map-top-left-easting < ${brE}) and ` +
        `(map-bottom-right-easting > ${tlE}) and ` +
        `(map-bottom-right-northing < ${tlN}) and ` +
        `(map-top-left-northing > ${brN})`;
      return v.matchMedia(query).matches;
    });
    expect(initial).toBe(true);
  });
});
