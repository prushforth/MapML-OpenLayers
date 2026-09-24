import { expect, test } from '@playwright/test';

/**
 * `<map-link rel="tile" type="text/mapml">` — the templated link whose tile
 * URLs resolve to per-tile MapML DOCUMENTS rather than images. Adapted from
 * MapML.js `test/e2e/layers/templatedMapMLTileLayer.test.js` /
 * `clientTemplatedTileLayer.test.js`, asserting native OpenLayers + DOM state.
 *
 * The fixture data is a trimmed capture of GeoServer's
 * `mapmlusetiles:true;mapmlusefeatures:true` output for the Spearfish layer
 * group: each tile document carries one raster `<map-tile>` plus the
 * `<map-feature>`s clipped to that tile.
 */

const TRANSPARENT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

// Resolve the stroke colour the named feature class ended up painted with.
// Styles resolve asynchronously (the <map-style> connects after the viewer is
// ready), so callers poll this.
const strokeOfClass = (page, className) =>
  page.evaluate((cls) => {
    const layerEl = document.querySelector('map-layer');
    const link =
      layerEl.querySelector('map-link[rel=tile]') ??
      layerEl.shadowRoot?.querySelector('map-link[rel=tile]');
    for (const sub of link?._featuresLayer?.getLayer().getLayers().getArray() ??
      []) {
      if (!sub.getSource || !sub.getSource().getFeatures) continue;
      for (const feature of sub.getSource().getFeatures()) {
        if (feature._featureEl?.classList.contains(cls)) {
          const style = feature.getStyle();
          // A span-split boundary carries a STYLE ARRAY (fill-only + outline
          // stroke + visible spans); find the style that actually strokes.
          const s = Array.isArray(style)
            ? style.find((st) => st?.getStroke())
            : style;
          return s?.getStroke()?.getColor() ?? null;
        }
      }
    }
    return null;
  }, className);

const expectStrokeOfClass = (page, className, color) =>
  expect.poll(() => strokeOfClass(page, className)).toBe(color);

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**/*.png', (route) =>
    route.fulfill({ contentType: 'image/png', body: TRANSPARENT_PNG })
  );
  await page.goto('/test/fixtures/text-mapml-tiles.html', {
    waitUntil: 'load'
  });
  // Ready once the link has grafted at least one tile document.
  await page.waitForFunction(() => {
    const link = document.querySelector('map-link[rel=tile]');
    return Boolean(
      link?.shadowRoot &&
        link.shadowRoot.querySelectorAll('map-feature').length > 0
    );
  });
});

test('the visible tile documents are fetched and grafted into the link shadow root', async ({
  page
}) => {
  const state = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=tile]');
    return {
      hasShadow: link.shadowRoot !== null,
      tiles: link.shadowRoot.querySelectorAll('map-tile').length,
      features: link.shadowRoot.querySelectorAll('map-feature').length,
      lightDOMFeatures: link.querySelectorAll('map-feature').length
    };
  });
  expect(state.hasShadow).toBe(true);
  // One <map-tile> per grafted tile document, several features each.
  expect(state.tiles).toBeGreaterThan(1);
  expect(state.features).toBeGreaterThan(1);
  expect(state.lightDOMFeatures).toBe(0);
});

test('only the tile documents covering the view are requested', async ({
  page
}) => {
  const requested = [];
  await page.route('**/mapml-tiles/**', (route) => {
    requested.push(new URL(route.request().url()).pathname);
    return route.continue();
  });
  // Force a reload of the tile set.
  await page.evaluate(() => {
    document.querySelector('map-link[rel=tile]')._featuresLayer.redraw();
  });
  await page.waitForTimeout(500);
  // The fixture only holds z12 cols 866-869 / rows 1481-1483; a 512px viewport
  // at zoom 12 covers a subset of those and must not stray outside the extent.
  for (const path of requested) {
    const [, z, x, y] = path.match(/mapml-tiles\/(\d+)\/(\d+)\/(\d+)\.mapml$/);
    expect(Number(z)).toBe(12);
    expect(Number(x)).toBeGreaterThanOrEqual(866);
    expect(Number(x)).toBeLessThanOrEqual(869);
    expect(Number(y)).toBeGreaterThanOrEqual(1481);
    expect(Number(y)).toBeLessThanOrEqual(1483);
  }
});

test('the grafted tiles and features render as sub-layers of the extent group', async ({
  page
}) => {
  const rendered = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=tile]');
    const group = link._featuresLayer?.getLayer();
    const children = group ? group.getLayers().getArray() : [];
    return {
      hasGroup: Boolean(group),
      // a MapTileLayer run and a MapFeatureLayer run per grafted document
      tileLayers: children.filter((l) => Array.isArray(l._mapTiles)).length,
      olFeatures: children
        .filter((l) => l.getSource && l.getSource().getFeatures)
        .reduce((n, l) => n + l.getSource().getFeatures().length, 0),
      // nested in the extent's group, like every other templated link
      inExtentGroup: document
        .querySelector('map-extent')
        .getLayerGroup()
        .getLayers()
        .getArray()
        .includes(group)
    };
  });
  expect(rendered.hasGroup).toBe(true);
  expect(rendered.tileLayers).toBeGreaterThan(1);
  expect(rendered.olFeatures).toBeGreaterThan(1);
  expect(rendered.inExtentGroup).toBe(true);
});

test('every raster tile run renders beneath every feature run (painter order)', async ({
  page
}) => {
  // GeoServer's tiled response lists the raster <map-tile> runs before the
  // <map-feature> runs; the raster is a basemap and must stay underneath. The
  // controller group carries no leaf zIndex, so OL paints in collection order —
  // assert that order keeps all tile sub-layers ahead of all feature sub-layers
  // in the FLATTENED render order, independent of graft/async timing.
  const kinds = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=tile]');
    return link._featuresLayer
      .getLayer()
      .getLayers()
      .getArray()
      .map((l) => (Array.isArray(l._mapTiles) ? 'tile' : 'feature'));
  });
  expect(kinds.filter((k) => k === 'tile').length).toBeGreaterThan(1);
  expect(kinds.filter((k) => k === 'feature').length).toBeGreaterThan(1);
  // No tile may appear after the first feature in paint order.
  expect(kinds.indexOf('tile')).toBeLessThan(kinds.indexOf('feature'));
  expect(kinds.lastIndexOf('tile')).toBeLessThan(kinds.indexOf('feature'));
});

test('the raster <map-tile> of each document is requested at its own tilematrix zoom', async ({
  page
}) => {
  const tiles = await page.evaluate(() =>
    [...document.querySelector('map-link[rel=tile]').shadowRoot
      .querySelectorAll('map-tile')]
      .map((t) => ({ zoom: t.zoom, col: t.col, row: t.row, src: t.src }))
  );
  expect(tiles.length).toBeGreaterThan(1);
  for (const tile of tiles) {
    expect(tile.zoom).toBe(12);
    expect(tile.src).toContain(`/tiles/12/${tile.col}/${tile.row}.png`);
  }
});

test('the layer <map-style> styles the tiled features', async ({ page }) => {
  // GeoServer sends tile documents with no styles, so the feature style must
  // resolve from the <map-style> in the owning <map-layer>.
  await expectStrokeOfClass(
    page,
    'simple_streams-r1-s1',
    'rgb(0, 62, 186)'
  );
});

// Inspect the resolved style of the first span-bearing (tile-clipped) feature.
const spanFeatureStyle = (page) =>
  page.evaluate(() => {
    const layerEl = document.querySelector('map-layer');
    const link =
      layerEl.querySelector('map-link[rel=tile]') ??
      layerEl.shadowRoot?.querySelector('map-link[rel=tile]');
    for (const sub of link?._featuresLayer?.getLayer().getLayers().getArray() ??
      []) {
      if (!sub.getSource || !sub.getSource().getFeatures) continue;
      for (const feature of sub.getSource().getFeatures()) {
        if (!feature._spanOutline) continue;
        const style = feature.getStyle();
        if (!Array.isArray(style)) continue;
        return {
          isArray: true,
          spanSegments: feature._spanOutline.segments.length,
          // The whole-ring fill layer carries a fill but no stroke.
          fillNoStroke: style.some((s) => s.getFill() && !s.getStroke()),
          // Geometry-bearing styles are the drawn boundary runs; a hidden
          // `.bbox` span contributes none.
          strokedRuns: style
            .filter((s) => s.getGeometry())
            .map((s) => ({
              type: s.getGeometry().getType(),
              stroke: s.getStroke()?.getColor()
            }))
        };
      }
    }
    return null;
  });

test('<map-span> tile boundaries are hidden while the outline is stroked', async ({
  page
}) => {
  // The layer <map-style> hides `.bbox` (the synthetic tile-clip edges) and
  // styles `.restricted-r1-s1` with a red fill + #AA0000 stroke. The span-split
  // boundary must therefore render as: a fill-only layer, a stroked OUTLINE of
  // the retained runs, and NO stroke for the hidden span.
  const info = await expect
    .poll(() => spanFeatureStyle(page))
    .not.toBe(null)
    .then(() => spanFeatureStyle(page));

  expect(info.isArray).toBe(true);
  // Each restricted tile feature carries at least one <map-span class="bbox">.
  expect(info.spanSegments).toBeGreaterThanOrEqual(1);
  expect(info.fillNoStroke).toBe(true);
  // Exactly the outline (the retained non-span runs) is stroked; the hidden
  // `.bbox` span adds no LineString style.
  expect(info.strokedRuns.length).toBe(1);
  expect(info.strokedRuns[0].type).toBe('MultiLineString');
  expect(info.strokedRuns[0].stroke).toBe('rgb(170, 0, 0)');
});

test('panning away from the extent removes the tiled content', async ({
  page
}) => {
  await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    viewer.zoomTo(0, 0, 12);
  });
  await page.waitForFunction(() => {
    const link = document.querySelector('map-link[rel=tile]');
    return link.shadowRoot.querySelectorAll('map-feature').length === 0;
  });
  const layers = await page.evaluate(
    () =>
      document.querySelector('map-link[rel=tile]')._featuresLayer.getLayer()
        .getLayers().getLength()
  );
  expect(layers).toBe(0);
});

/**
 * The production shape: a remote `<map-layer src>` whose fetched document
 * supplies BOTH the `<map-style>` and the `rel=tile` link, grafted into the
 * layer's shadow root rather than authored in light DOM.
 */
test.describe('remote <map-layer src>', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/test/fixtures/text-mapml-tiles-remote.html', {
      waitUntil: 'load'
    });
    await page.waitForFunction(() => {
      const link = document
        .querySelector('map-layer')
        .shadowRoot?.querySelector('map-link[rel=tile]');
      return Boolean(link?.shadowRoot?.querySelectorAll('map-feature').length);
    });
  });

  test('the grafted link renders its tile documents', async ({ page }) => {
    const state = await page.evaluate(() => {
      const link = document
        .querySelector('map-layer')
        .shadowRoot.querySelector('map-link[rel=tile]');
      const children = link._featuresLayer.getLayer().getLayers().getArray();
      return {
        tiles: link.shadowRoot.querySelectorAll('map-tile').length,
        tileLayers: children.filter((l) => Array.isArray(l._mapTiles)).length,
        olFeatures: children
          .filter((l) => l.getSource && l.getSource().getFeatures)
          .reduce((n, l) => n + l.getSource().getFeatures().length, 0)
      };
    });
    expect(state.tiles).toBeGreaterThan(1);
    expect(state.tileLayers).toBeGreaterThan(1);
    expect(state.olFeatures).toBeGreaterThan(1);
  });

  test('the shadow-root <map-style> styles the tiled features', async ({
    page
  }) => {
    await expectStrokeOfClass(page, 'restricted-r1-s1', 'rgb(170, 0, 0)');
  });

  /**
   * A relative `tref` in a fetched layer document resolves against THAT
   * document, not against the page naming it (MapML.js resolves the tref in
   * `_initTemplateVars` with `getBase()`). The fixture document sits one folder
   * below the page, so page-relative resolution would miss the tiles entirely.
   */
  test('a relative tref resolves against the layer document', async ({
    page
  }) => {
    const requested = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.endsWith('.mapml')) requested.push(pathname);
    });
    await page.goto('/test/fixtures/text-mapml-tiles-remote-relative.html', {
      waitUntil: 'load'
    });
    await page.waitForFunction(() => {
      const link = document
        .querySelector('map-layer')
        .shadowRoot?.querySelector('map-link[rel=tile]');
      return Boolean(link?.shadowRoot?.querySelectorAll('map-feature').length);
    });
    const template = await page.evaluate(
      () =>
        String(
          document
            .querySelector('map-layer')
            .shadowRoot.querySelector('map-link[rel=tile]')._templateVars
            .template
        )
    );
    expect(template).toBe(
      new URL(
        '/test/fixtures/mapml-tiles/{z}/{x}/{y}.mapml',
        page.url()
      ).href.replaceAll('%7B', '{').replaceAll('%7D', '}')
    );
    expect(
      requested.filter((p) => p.startsWith('/test/fixtures/mapml-tiles/')).length
    ).toBeGreaterThan(0);
  });
});
