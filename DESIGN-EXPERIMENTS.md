# Design experiments & deferred-behaviour log

Behaviours that are deliberately shipped as-is (usually for MapML.js 1:1 parity)
but are candidates for change once we can evaluate alternatives — ideally with a
focus group comparing explicit variants. Each entry: what happens now, why, the
variants to try, and how to evaluate.

---

## DE-1 — Popup auto-pan moves the map (esp. under the feature-index reticle)

**Status:** deferred / needs design experiments.
**Area:** feature & query popups; feature-index a11y overlay.

### Current behaviour (as shipped)
Feature and query popups open with auto-pan enabled, so when a popup doesn't fit
in the current view the map pans the minimum amount needed to bring the whole
popup into view. This is faithful to MapML.js, which binds Leaflet popups with
`autoPan: true` (see `mapml.js/src/map-feature.js` and
`mapml.js/src/mapml/handlers/QueryHandler.js`), and Leaflet's default. Our
OpenLayers port uses an `ol/Overlay` with `autoPan: true`
(`src/mapml/handlers/FeatureInteraction.js`) to match.

### The problem
The feature-index overlay centres a fixed **reticle** and lists the features
under it. Activating a listed feature (number keys `1`–`7`) opens its popup; if
that popup auto-pans, the map shifts and **different features fall under the
reticle**, so the list the user was reading no longer matches what's centred.
The auto-pan is inherent to `autoPan: true` + a centred reticle — it is not a
port defect, but the combination is arguably wrong for the feature-index UX.

### Variants to prototype (build as toggleable experiments)
1. **Match now (baseline):** `autoPan: true` everywhere. (Current.)
2. **No auto-pan for feature-index-activated popups only:** keep `autoPan: true`
   for direct clicks/query, but open feature-index (`1`–`7`) popups with
   `autoPan: false` so the reticle contents stay stable.
3. **No auto-pan anywhere:** `autoPan: false` for all feature/query popups;
   let popups clip at the viewport edge.
4. **Auto-pan but re-pin the reticle:** allow the pan, then recompute/re-render
   the feature-index list against the *new* centre so the list stays truthful.
5. **Popup placement instead of map pan:** flip popup positioning
   (above/below/side) to fit without moving the map (`autoPan: false` +
   smart `positioning`).

### How to evaluate
Stand up the variants behind a query param or `controlslist`/preference flag on
a shared experiment page so a focus group can switch between them on the same
data and judge: does the map moving feel disorienting? Does a clipped popup feel
worse than a moved map? Is list/reticle consistency more important than seeing
the whole popup?

### Pointers
- Port site of the OL popup: `src/mapml/handlers/FeatureInteraction.js`
  (`autoPan: true` on the `ol/Overlay`).
- Feature-index activation path: `src/mapml/handlers/FeatureIndex.js`
  (`_activateFeature` → `openPopup`) and
  `src/mapml/layers/FeatureIndexOverlay.js` (number-key handler).
- MapML.js reference: `mapml.js/src/map-feature.js`,
  `mapml.js/src/mapml/handlers/QueryHandler.js`.

---

## DE-2 — Top-left corner anchor control (Fullscreen vs Zoom)

**Status:** deferred / needs a focus-group A/B.
**Area:** control tab order (per-corner anchors).

### Current behaviour (as shipped)
Controls tab in spatial corner order (top-left → top-right → bottom-left →
bottom-right), and each corner has a *fixed anchor* control that always leads it
so screen-reader users hear a stable first control per corner
(`_orderControls()` in `src/mapml-viewer.js`, `dataset.mapmlOrder = 0`). The
recorded anchors are: top-right = Layer control, bottom-right = Attribution,
bottom-left = Scale bar, top-left = Zoom (conventional).

### The idea to test
Make **Fullscreen** the top-left anchor instead of Zoom. Rationale: when the map
is small, the first thing a user wants is to enlarge it; anchoring Fullscreen
first in the reading order surfaces that. This also mitigates today's failure
mode where fullscreen is easy to lose when the map is too short. (Note: this OL
port currently exposes fullscreen only via the context menu / keyboard — no
corner button yet — so this experiment also implies adding a top-left Fullscreen
button.)

### Variants to prototype
1. **Zoom anchors top-left** (conventional; current intent).
2. **Fullscreen anchors top-left**, Zoom follows.
3. **Fullscreen anchors top-left only below a size threshold** (responsive: the
   anchor swaps to Fullscreen when the map is "too small").

### How to evaluate
Add the top-left controls behind a flag and let a focus group compare reading
order + discoverability of "make the map bigger," especially on small maps.

### Pointers
- Ordering mechanism + recorded anchors: `src/mapml-viewer.js`
  (`CONTROL_CORNER_ORDER`, `_orderControls`, `dataset.mapmlCorner` /
  `dataset.mapmlOrder`).
- MapML.js references: `mapml.js/src/mapml/control/FullscreenButton.js`
  (`position: 'topleft'`), and the other `*Button.js` `position` fields.

---

## DE-3 — Responsive search-panel close affordance on narrow maps

**Status:** implemented (deliberate deviation from MapML.js 1:1).
**Area:** search control (`controlslist="search"`).

### The problem (upstream behaviour)
MapML.js's search panel is a fixed 250px-wide slide-in whose close button hangs
24px off the panel's right edge (`.mapml-search-close { right: -24px }` in
`mapml.js/src/mapml.css`; the same in MapML-MapLibre's `searchControl.css.ts`).
When the **map** is narrower than 250px + 24px — e.g. a phone-sized map that
isn't the full width of the screen — that close ledge is clipped off the right
edge of the map. Because it's the only in-panel dismiss affordance for a pointer
user, the panel becomes a trap that can only be escaped by reloading the page.
A viewport media query wouldn't catch this: the map, not the screen, is narrow.

### What we ship (the fix)
`src/mapml/control/searchControl.css.js` sizes the panel
`width: min(250px, calc(100% - 26px))`. The `100%` resolves against the map
container (`.mapml-container`), so the panel reacts to the *map's* width (the
same basis as the existing `mapmlviewer` CSS container query), reserving 26px
for the 24px ledge (+2px margin). On maps ≥ 276px wide this is byte-for-byte the
upstream 250px layout; narrower maps shrink the panel just enough to keep the
close button on-screen and clickable. Keyboard users already had `Escape`.

Regression test: `test/search.test.js` opens the panel on a 240px-wide map and
asserts the close button's right edge stays within the map bounds and that
clicking it dismisses the panel.

### Variants that were considered
1. **Cap the panel width** (shipped): simplest, no JS, continuous across the
   whole width range, preserves the upstream look on roomy maps.
2. **Container query that moves the close button *inside* the panel** below a
   width threshold: keeps the panel full-width but adds a breakpoint and a
   second close layout to maintain.
3. **A second (always-inside) close control**: extra affordance, more DOM.

Option 1 was chosen for minimality and because it degrades gracefully.

