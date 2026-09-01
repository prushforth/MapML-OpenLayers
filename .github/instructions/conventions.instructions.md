---
description: MapML-OpenLayers codebase conventions and verified practices (the committed, cross-machine copy of repo memory). Read before editing.
applyTo: '**'
---

# MapML-OpenLayers conventions

This is the durable, committed copy of the AI "repo memory" for this project.
Copilot's per-machine repo memory lives outside git (in VS Code
workspaceStorage) and does NOT travel between machines — this file does. Keep
stable, verified facts here; use scratch repo memory for in-progress notes and
promote anything worth keeping into this file.

## Workspace layout (to recreate on another machine)

This is a **multi-root** workspace of three sibling git repos, all on branch
`main`:

| Folder | Branch | Origin remote |
|---|---|---|
| `MapML-OpenLayers` (this repo, the OpenLayers port) | `main` | https://github.com/prushforth/MapML-OpenLayers.git |
| `mapml.js` (the Leaflet reference implementation) | `main` | https://github.com/prushforth/MapML.js.git |
| `MapML-MapLibre` (the MapLibre port) | `main` | https://github.com/prushforth/MapML-MapLibre.git |

To recreate: clone the three repos as sibling folders, check out `main` in each,
and open the multi-root workspace (`*.code-workspace`) that lists all three.
`mapml.js` is the reference — port it faithfully so the trees diff ~1:1.

## Port, don't rewrite
- MapML.js (Leaflet) is the reference implementation; mirror file names and
  structure so the two trees diff ~1:1. Prefer porting upstream tests/fixtures
  over writing new ones, asserting against native OpenLayers state.

## Test fixtures
- NO `document.write` — author `<mapml-viewer>` and its MapML as static HTML in
  `<body>` (`/src/index.js` is a deferred module, so static custom-element markup
  is already in the DOM when it upgrades). If a fixture must vary at load time,
  use a classic `<script>` AFTER the markup that sets attributes on the already
  parsed elements.
- Every fixture with `<map-layer>` needs a `map-layer{display:none}` style (the
  elements are otherwise visible before upgrade). HTML is excluded from Prettier.
- Source must stay ESLint-clean without blanket disables. Prefer smaller files.

## Shadow-root styles (`*.css.js`)
- Control CSS lives in `*.css.js` template-literal modules injected into the
  viewer shadow root. NEVER put backticks in CSS comments there — they terminate
  the JS template literal and the viewer silently fails to upgrade (no shadowRoot).
- `.ol-control`-tagged custom controls inherit ol.css (`padding:2px`, translucent
  bg, `button{margin:1px}`, gray hover/focus outline). To match the non-.ol-control
  layer control: `padding:0; background:#fff; border:1px solid #e3e3e3;
  border-radius:4px; box-shadow:rgb(0 0 0/30%) 0 1px 4px -1px; font-size:12px;`
  and button `margin:0`. `right:.5em` resolves against the element's OWN
  font-size — set font-size:12px to align (else 16px inherited → 2px off).
- Shadow-root `<style>` is injected once at element upgrade, so Vite HMR of a
  `*.css.js` module does NOT restyle an already-upgraded viewer — RELOAD the page
  to see CSS changes on the dev server.
- Feature-index results menu responsiveness uses CSS container queries ported 1:1
  from MapML.js: container declared on `.mapml-container` (MapML.js uses
  `.leaflet-container`); `@container (max-width:650px){width:70cqw}` and
  `(max-width:390px){bottom:100px}`. Without a declared container it sticks at 450px.
- Reticle (`.mapml-feature-index-box` z-index 10000) draws OVER the menu
  (`.mapml-feature-index` z-index 1000) — identical to MapML.js; overlap on
  short/narrow maps is upstream behaviour, kept 1:1.

## Keyboard focus / OL-vs-Leaflet parity
- OL does NOT move DOM focus into the map on mouse drag/click (Leaflet DOES focus
  its container). After a mouse pan, focus sits on `<body>` and map-focused
  keyboard features (MapKeyboard pan/zoom, feature-index number keys `1`-`9`) go
  dead. FIX in `src/mapml-viewer.js`: right after `new Map(...)`, give the
  viewport `tabindex=-1` and on `pointerdown` (excluding `.ol-control` targets)
  call `viewport.focus({preventScroll:true})`. Pointer focus is NOT :focus-visible
  so it doesn't trip the focus ring. Regression test in `test/feature-index.test.js`
  ("a pointerdown on the map surface refocuses...").
- Number-key handler is on `this._map.getViewport()` (FeatureIndexOverlay.enable),
  so it only fires when focus is inside the map — same design as MapML.js/MapLibre.

## Control tab order (accessibility)
- Full tab order: viewer host (whole-map focus ring, `:host(:focus-within)`) →
  features (ONE tab stop; arrow keys move between features) → controls in spatial
  corner order top-left → top-right → bottom-left → bottom-right.
- Viewer host also gets `role="application"` (matches MapML.js); accessible name
  comes from `<map-caption>` via map-caption.js. No hardcoded "Interactive map".
- OL renders ALL controls into one `.ol-overlaycontainer-stopevent` in add-order
  and positions them via absolute CSS, so DOM/tab order ≠ spatial. Fix:
  `_orderControls()` in mapml-viewer.js re-sorts control elements by
  `dataset.mapmlCorner` (CONTROL_CORNER_ORDER) then `dataset.mapmlOrder`. Tag
  EVERY new control with both; call `_orderControls()` after adding it.
- GOTCHA: the layer control element is `mapml-layer-control leaflet-control-layers`
  and has NO `ol-control` class — select controls by `[data-mapml-corner]`, not
  `.ol-control`. The popup overlay lives in the same container
  (`.ol-overlay-container`) and is intentionally untagged so it's excluded.
- Fixed per-corner ANCHOR (mapmlOrder 0) leads each corner for SR predictability:
  top-right=Layer control, bottom-right=Attribution, bottom-left=Scale bar,
  top-left=Fullscreen (under evaluation) else Zoom. Fullscreen-as-top-left-anchor
  = DE-2 in `DESIGN-EXPERIMENTS.md`. Tab-order test in feature-index.test.js.

## Focus-ring rendering (whole-map + features + controls) — one owned colour
- ALL focus rings share `--mapml-focus-ring-color: #e59700` (ochre), defined on
  `:host` in mapml-viewer.js and inherited through the shadow root. A
  `@media (forced-colors: active)` block swaps it to the `Highlight` system
  colour. We OWN the colour (no `-webkit-focus-ring-color`) so it's consistent
  cross-platform and prefix-free. Change the value in one place to restyle all.
- WHY not the native UA ring: the controls' ochre came from the UA stylesheet
  applying `outline-color: -webkit-focus-ring-color` to native FORM CONTROLS only.
  `outline-style: auto` is a STYLE not a colour — on a custom element or ::after
  it falls back to `currentColor` (black). No standard/unprefixed keyword names
  that UA ochre (`AccentColor`=black, `Highlight`/`SelectedItem`=blue here). So to
  match everything without the prefix we own the colour and override the controls
  (old `outline: revert` → `2px solid var(--mapml-focus-ring-color)`).
- Whole-map ring: `:host(:focus-within) .ol-viewport::after { content:'';
  position:absolute; inset:0; pointer-events:none;
  outline:2px solid var(--mapml-focus-ring-color); outline-offset:-3px }`. MUST be
  ::after on the TOP-most map child (`.ol-viewport`): an inset outline on
  `.mapml-container` paints UNDER the tile canvas (invisible), and an OUTSET
  outline is clipped by `:host{contain:content}` paint containment.
- Focus target facts (verified): host has tabindex=0, shadowRoot.delegatesFocus
  =false. First real Tab into the viewer rests focus ON the host itself
  (`:host(:focus-visible)` true, no descendant focused) = the whole-map focus
  state; the NEXT Tab moves to a feature proxy, then controls. The map ring uses
  `:focus-within` (not `:focus-visible`) so it also stays lit while an inner
  feature/control is focused — intentional.
- Feature ring (`.mapml-feature-focus-ring`): a positioned div, shown via JS
  (`focusRing.style.display='block'` in FeatureIndex.js `_onFocusIn`); reads
  `outline: 2px solid var(--mapml-focus-ring-color)`.
- Controls: featureIndexControl.css.js + attributionControl.css.js keep the
  `:focus:not(:focus-visible){outline:none}` hack (suppress ol.css gray ring) and
  draw `:focus-visible{ outline:2px solid var(--mapml-focus-ring-color) }`. Layer
  control (NOT .ol-control) gets its own `:is(a,button,input):focus-visible` rule
  in layerControl.css.js. Test: keyboard.test.js "the viewport shows a focus ring"
  asserts `getComputedStyle(viewport,'::after').outlineColor === 'rgb(229,151,0)'`.

## Deferred behaviour / design experiments
- Popup `autoPan: true` (matches MapML.js Leaflet default) moves the map to fit a
  popup; under the centred feature-index reticle this changes which features are
  listed. Kept 1:1; logged as DE-1 in `DESIGN-EXPERIMENTS.md` for evaluation.

## Playwright gotcha (this environment)
- Synthetic mouse COORDINATES (`page.mouse.click(x,y)`) are unreliable here
  (DPR/port-forwarding) — they may not reach the OL viewport. Prefer dispatching a
  real `new PointerEvent('pointerdown',{bubbles:true})` on `.ol-layers`, or
  locator-based clicks, to exercise pointer handlers.

## Experiments build
- `npm run experiments` = `vite build && node scripts/copy-to-experiments.js`
  (copies `dist/` to `~/experiments/dist/MapML-OpenLayers/dist`). Experiments are
  served separately (e.g. live-server on :5501); hard-refresh to bypass its cache.
