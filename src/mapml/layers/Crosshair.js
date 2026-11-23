/**
 * `Crosshair` — the query crosshair: a reticle at the map centre, shown while
 * the map itself has keyboard focus and one of its layers is queryable, to
 * mark where Space/Enter queries.
 *
 * Port of MapML.js's `src/mapml/layers/Crosshair.js` (a Leaflet `Layer`):
 *   - the "map itself" is the viewer element (where Tab rests) or the OL
 *     viewport (focused on pointerdown), the analogs of Leaflet's container;
 *   - Leaflet's `layerchange layeradd layerremove overlayremove` and
 *     `viewreset move moveend` become the map's layer tree `change` (layer and
 *     extent groups shown, hidden, added or removed), `mapml:layerschanged`
 *     and `moveend`;
 *   - MapML.js hides it with `.leaflet-container:not(:focus-within)` CSS; here
 *     the viewer's `:focus-within` is read on focusin/focusout, because a
 *     web-map's focus rests on the `<map>`, outside the shadow host.
 */

// SVG crosshair design from https://github.com/xguaita/Leaflet.MapCenterCoord/blob/master/src/icons/MapCenterCoordIcon1.svg?short_path=81a5c76
// Optimized with SVGOMG: https://jakearchibald.github.io/svgomg/
const CROSSHAIR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" xml:space="preserve" viewBox="0 0 100 100"><g stroke="#fff" stroke-linecap="round" stroke-linejoin="round"><circle cx="50.028" cy="50.219" r="3.923" stroke-width="2" color="currentColor" overflow="visible"/><path stroke-width="3" d="M4.973 54.424h31.768a4.204 4.204 0 1 0 0-8.409H4.973A4.203 4.203 0 0 0 .77 50.22a4.203 4.203 0 0 0 4.204 4.205z" color="currentColor" overflow="visible"/><path stroke-width="3" d="M54.232 5.165a4.204 4.204 0 1 0-8.408 0v31.767a4.204 4.204 0 1 0 8.408 0V5.165z"/><path stroke-width="3" d="M99.288 50.22a4.204 4.204 0 0 0-4.204-4.205H63.317a4.204 4.204 0 1 0 0 8.409h31.767a4.205 4.205 0 0 0 4.204-4.205zM45.823 95.274a4.204 4.204 0 1 0 8.409 0V63.506a4.204 4.204 0 1 0-8.409 0v31.768z" color="currentColor" overflow="visible"/></g></svg>`;

export class Crosshair {
  constructor(viewer) {
    this._viewer = viewer;
    this._map = viewer.map;
    // MapML.js `map.isFocused`: the last key event happened with focus on the
    // map itself (a mouse press or an opening popup clears it).
    this._isFocused = false;
    this._renderQueued = false;

    this._container = document.createElement('div');
    this._container.className = 'mapml-crosshair';
    this._container.innerHTML = CROSSHAIR_SVG;
    this._container.setAttribute('hidden', '');
    this._map.getViewport().appendChild(this._container);

    this._isMapFocused = this._isMapFocused.bind(this);
    this._onFocusChange = this._onFocusChange.bind(this);
    this._queueRender = this._queueRender.bind(this);

    for (const type of ['keydown', 'keyup', 'pointerdown']) {
      viewer.addEventListener(type, this._isMapFocused);
    }
    viewer.addEventListener('mapml:contentpopupopen', this._isMapFocused);
    viewer.addEventListener('focusin', this._onFocusChange);
    viewer.addEventListener('focusout', this._onFocusChange);
    viewer.addEventListener('mapml:layerschanged', this._queueRender);
    this._map.getLayerGroup().on('change', this._queueRender);
    this._map.on('moveend', this._queueRender);
  }

  destroy() {
    const viewer = this._viewer;
    for (const type of ['keydown', 'keyup', 'pointerdown']) {
      viewer.removeEventListener(type, this._isMapFocused);
    }
    viewer.removeEventListener('mapml:contentpopupopen', this._isMapFocused);
    viewer.removeEventListener('focusin', this._onFocusChange);
    viewer.removeEventListener('focusout', this._onFocusChange);
    viewer.removeEventListener('mapml:layerschanged', this._queueRender);
    this._map.getLayerGroup().un('change', this._queueRender);
    this._map.un('moveend', this._queueRender);
    this._container.remove();
  }

  // Whether the map ITSELF has focus: not a control, feature or popup in it.
  _hasMapFocus() {
    const inner = this._viewer.renderRoot?.activeElement ?? null;
    if (inner) return inner === this._map.getViewport();
    return this._viewer.matches(':focus');
  }

  _isMapFocused(e) {
    if (
      this._hasMapFocus() &&
      e.type === 'keydown' &&
      e.shiftKey &&
      e.key === 'Tab'
    ) {
      this._isFocused = false;
    } else {
      this._isFocused =
        this._hasMapFocus() && (e.type === 'keydown' || e.type === 'keyup');
    }
    this._render();
  }

  // focusout precedes the focus change; read the state once focus has landed.
  _onFocusChange() {
    setTimeout(() => this._render(), 0);
  }

  // The layer tree fires `change` for every source change too; coalesce.
  _queueRender() {
    if (this._renderQueued) return;
    this._renderQueued = true;
    queueMicrotask(() => {
      this._renderQueued = false;
      this._render();
    });
  }

  _hasQueryableLayer() {
    if (!this._isFocused) return false;
    return [...this._viewer.layers].some((layer) => layer.queryable?.());
  }

  _render() {
    const shown =
      this._viewer.matches(':focus-within') && this._hasQueryableLayer();
    this._container.toggleAttribute('hidden', !shown);
  }
}
