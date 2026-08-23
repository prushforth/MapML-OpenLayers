# Plan: Port MapML.js (Leaflet) to OpenLayers 10.10

## Context & goal
Build MapML-OpenLayers (`/home/prushforth/MapML-OpenLayers`, currently a bare
scaffold: package.json with `ol@10.10.0`, README, one initial commit, no src/tests)
by porting the MapML.js polyfill from Leaflet to OpenLayers 10.10.

Follow the **process/order** demonstrated by the MapML-MapLibre commit history —
incremental, test-gated "slices," each building on earlier tested development —
NOT its clean-room architecture. The distilled process lives in
`/home/prushforth/MapML-MapLibre/tests-migration.md` (triage of all 134 MapML.js
Playwright tests into DONE/PORT/DEFER/SKIP). MapLibre slice order was roughly:
scaffold+smoke → layer-control → raster tiles → attribution → context-menu →
controls-list → map-caption → map-meta → map-extent → features → query → search →
styles → i18n → remote layers → geojson → select/tile/pmtiles → matchMedia.

## Locked decisions (from user, 2026-08-22)
1. **Full multi-projection from the start** — port MapML.js's 4 CRS defs
   (OSMTILE/EPSG:3857, CBMTILE/EPSG:3978, APSTILE/EPSG:5936, WGS84/EPSG:4326).
   Nothing SKIPped for projection reasons (unlike MapLibre, which was Mercator-only
   and SKIPped ~25% of tests). OL enables this via ol/proj + proj4 + custom tilegrids.
2. **Hybrid architecture** — mirror MapML.js's custom-element layer file-for-file
   (framework-agnostic: markup parsing, attributes, events, a11y, child management);
   re-architect only the Leaflet-specific rendering internals against OpenLayers.
3. **Vite + Playwright only** — no Vitest/unit tests. Plain JS + JSDoc, Prettier, ESLint
   (per OL conventions + OL README). Vite dev server + build.
4. **Reuse & adapt MapML.js Playwright tests directly** — copy specs from
   `mapml.js/test/`, adapt selectors/CRS as each feature lands (leverages 1:1 mirror).
5. **Ship `<map is="web-map">`; do NOT ship `<layer->`** — the legacy `web-map.js`
   viewer element IS in scope (shares the viewer core with `<mapml-viewer>`); the
   `<layer->` alias is out (author `<map-layer>` only).
6. **Feature-index a11y overlay IS in scope** (NOT deferred). In MapML-MapLibre this
   shipped as a full control (bullhorn icon, top-right, gated by the `featureindex`
   `controlslist` token) plus a preference that is backwards-compatible with the
   mapml-extension's injection of that preference. Port the same here.
7. **mapml-extension is a dependency** — it is the single source of truth for the
   i18n / localized message files; source locale strings from it rather than
   re-authoring them. (Project added to the workspace for reference.)
8. **Step layers SKIP** — `featureStep` / `imageStep` / `tileStep` multi-zoom scaling
   are out of scope, as in MapML-MapLibre.
9. **Control button sizes + icons come from MapML-MapLibre, not MapML.js** — the
   MapLibre controls are more complete and appropriately sized. Copy their icon assets
   and button dimensions/CSS; only the control *behaviour* is ported from MapML.js.

## Leaflet -> OpenLayers abstraction mapping
- `L.map()` + custom CRS -> `ol/Map` + `ol/View` (View takes the projection).
- `proj4leaflet` `Proj.CRS` (6 nested crs objects, resolutions) -> `proj4.defs()` +
  `ol/proj` register + custom `ol/tilegrid/TileGrid` (origin + resolutions per CRS).
  Port `src/mapml/GlobalM.js` M.WGS84/CBMTILE/APSTILE/OSMTILE tables.
- `L.GridLayer` / templated tile layers -> `ol/layer/Tile` + `ol/source/XYZ` or custom
  `ol/source/TileImage`/`UrlTile` with a `tileUrlFunction` doing MapML template subst.
- `L.SVG` featureRenderer (focusable `<path>` DOM) -> `ol/layer/Vector` +
  `ol/source/Vector` + `ol/style`. **RISK: OL renders vectors to canvas, no per-feature
  DOM** -> keyboard/focus a11y needs a proxy-overlay (same problem MapLibre solved with
  FeatureFocusIndex). Alternative: `ol/renderer` SVG or a DOM overlay of focus proxies.
- `L.Control` -> `ol/control/Control`. `L.Handler` -> `ol/interaction/Interaction`.
  (Control button sizes + icon assets sourced from MapML-MapLibre, not MapML.js;
  only control behaviour is ported from MapML.js.)
- `L.DomUtil`/`DomEvent`/`point`/`bounds`/`latLng` -> plain DOM + `ol/dom` + OL coord math.
- proj4leaflet dependency dropped; use `proj4` (already OL-compatible).

## Reference files
MapML.js (template):
- src/mapml/GlobalM.js — projection/CRS tables (CRITICAL, port first)
- src/mapml-viewer.js — viewer element, _createMap()
- src/mapml/layers/*.js — MapLayer, MapTileLayer, MapFeatureLayer, Templated* (re-arch to OL)
- src/mapml/features/featureRenderer.js, geometry.js, path.js — SVG rendering (re-arch)
- src/mapml/control/*.js — 8 controls -> ol/control
- src/mapml/handlers/*.js — Query, ContextMenu, FeatureIndex, AnnounceMovement, keyboard
- src/mapml/utils/Util.js — coord transforms
- src/mapml/layers/FeatureIndexOverlay.js — feature-index a11y overlay (IN scope)
- src/web-map.js — <map is="web-map"> legacy viewer element (IN scope)
- src/map-*.js — the custom elements (mirror these closely)
- test/ — Playwright specs to reuse/adapt
MapML-MapLibre (process reference only): tests-migration.md, TODO.md;
  feature-index overlay commit history (control + mapml-extension-compatible preference);
  src/controls/* — source of control button sizes + icon assets (copy assets/CSS).
mapml-extension (dependency + reference): i18n / localized message files;
  the `featureindex` preference-injection contract to stay compatible with.
MapML-OpenLayers (target): package.json, README.md (says mirror MapML.js 1:1)

## Phased plan (each phase test-gated, builds on prior)
Phase 0 Tooling & scaffold: Vite config, Playwright config, ESLint/Prettier, npm scripts
  (dev/build/test/lint), src/ tree mirroring MapML.js (map-*.js + mapml/{control,
  elementSupport,features,handlers,layers,utils}), index.html + demo/ + test fixtures
  server (Vite serves fixtures; port MapML.js test/server.js pattern if needed).
Phase 1 Core map + projections + smoke: port GlobalM.js -> OL proj/tilegrid for all 4
  CRS; mapml-viewer creates ol/Map+View; minimal <map-layer> tile render; adapt
  smoke.spec.ts to assert viewer+layer render in each projection.
Phase 2 Layer control + controls-list + attribution + map-caption (ol/control based);
  add <map is="web-map"> element sharing the viewer core.
Phase 3 map-meta + extent derivation + <map-extent> element + <map-input>.
Phase 4 Raster tiles: templated tile layer, tms, bbox/GetMap tref, across projections.
Phase 5 Features: <map-feature>/<map-geometry>/<map-properties>/<map-span> rendering via
  ol/Vector; feature interactivity (hover/click popup); a11y focus-proxy overlay (RISK).
Phase 6 Context menu, history, keyboard nav, crosshair/reticle, scroll guards;
  feature-index a11y overlay control (featureindex controlslist token) + preference
  kept backwards-compatible with mapml-extension's preference injection.
Phase 7 Query: <map-link rel="query"> (html/text/mapml/geojson), popup aggregation+nav.
Phase 8 Remote layers (<map-layer src=>) + <map-link> templated features/images + shadow graft.
Phase 9 Styles: <map-style>, <map-link rel="style">, alternate stylesheet switching, media.
Phase 10 Search, i18n/localization (locale strings sourced from mapml-extension),
  locate API+button, announce-movement, static attribute.
Phase 11 geojson2mapml/mapml2geojson, <map-a>, <map-select>, <map-tile>, pmtiles/MVT.
Phase 12 matchMedia (projection/zoom/bbox/color-scheme/lang). NOTE: OL CAN do live
  projection switching (unlike MapLibre) -> map-projectionchange re-render is IN scope.

## Verification
- Per slice: adapted Playwright specs green (`npm test`); lint/format clean.
- Projection matrix: smoke + tile + feature render verified in all 4 CRS.
- Screenshot-based visual regression where practical (repo instruction favours this).
- Manual: demo/ pages per feature open in `npm run dev`.

## Scope boundaries
- IN: the map-* custom elements + `<map is="web-map">`, 4 projections,
  feature-index a11y overlay control, mapml-extension i18n dependency,
  e2e Playwright coverage.
- OUT: `<layer->` legacy alias; step layers (featureStep/imageStep/tileStep);
  proj4leaflet; MapLibre's renderer-agnostic architecture; Vitest unit tests.

## Open questions to resolve before/early in implementation
1. Feature a11y approach: SVG-overlay of focusable proxies vs ol SVG renderer?
   (Lean proxy overlay; decide in Phase 5. Note the feature-index overlay control
   likely reuses whatever focus-proxy mechanism is chosen.)
2. Reuse MapML.js proj4leaflet CRS numeric tables verbatim (resolutions/origins) — yes, port literally.
3. mapml-extension packaging: consume as an npm dependency vs. workspace/local reference
   for the locale files — confirm once the project is added to the workspace.
