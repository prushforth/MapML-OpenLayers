/**
 * `<mapml-viewer>` — root MapML map container.
 *
 * Phase 1: creates a native OpenLayers `Map` + `View` in the projection named
 * by the `projection` attribute, using the resolutions/extent derived from the
 * `M[projection]` tables (see mapml/geo/crs/olcrs.js). Method names mirror
 * MapML.js's viewer (`_initShadowRoot`, `_createMap`) to keep the two ports
 * diffable; the Leaflet `L.map(...)` call becomes an `ol/Map` + `View`.
 *
 * Controls, history, layer wiring and map-caption/locale handling are ported
 * in later phases.
 */
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import { defaults as defaultInteractions } from 'ol/interaction/defaults.js';
import { transform } from 'ol/proj.js';
import olCss from 'ol/ol.css?inline';

import './mapml/GlobalM.js';
import { getProjection } from './mapml/geo/crs/olcrs.js';
import { LayerControl } from './mapml/control/LayerControl.js';
import { layerControlCss } from './mapml/control/layerControl.css.js';
import { AttributionControl } from './mapml/control/AttributionControl.js';
import { attributionControlCss } from './mapml/control/attributionControl.css.js';
import { MapHistory } from './mapml/handlers/MapHistory.js';
import { MapKeyboard } from './mapml/handlers/MapKeyboard.js';
import { ContextMenu } from './mapml/handlers/ContextMenu.js';
import { contextMenuCss } from './mapml/handlers/contextMenu.css.js';
import { FeatureInteraction } from './mapml/handlers/FeatureInteraction.js';
import { FeatureIndex } from './mapml/handlers/FeatureIndex.js';
import { featureInteractionCss } from './mapml/handlers/featureInteraction.css.js';

const DEFAULT_PROJECTION = 'OSMTILE';

export class HTMLMapmlViewerElement extends HTMLElement {
  static get observedAttributes() {
    return ['lat', 'lon', 'zoom', 'projection', 'controls'];
  }

  constructor() {
    super();
    // Resolved once _createMap() has run, so children (which upgrade before
    // the parent's connectedCallback) can await the map before adding layers.
    this._ready = new Promise((resolve) => {
      this._resolveReady = resolve;
    });
  }

  get map() {
    return this._map;
  }

  // UI strings for the viewer chrome (layer control, context menu, etc.),
  // resolved from the element's `:lang()` by _setLocale(). Falls back to the
  // browser-picked default before connection.
  get locale() {
    return this._locale || window.M.options.locale;
  }

  _setLocale() {
    if (this.closest(':lang(fr)') === this) {
      this._locale = window.M.options.localeFr;
    } else if (this.closest(':lang(en)') === this) {
      this._locale = window.M.options.localeEn;
    } else {
      // "browser" locale
      this._locale = window.M.options.locale;
    }
  }

  // The direct-child <map-layer> elements, in DOM order.
  get layers() {
    return Array.from(this.querySelectorAll(':scope > map-layer'));
  }

  whenReady() {
    return this._ready;
  }

  get projection() {
    return this.getAttribute('projection') || DEFAULT_PROJECTION;
  }
  get lat() {
    return +(this.getAttribute('lat') || 0);
  }
  get lon() {
    return +(this.getAttribute('lon') || 0);
  }
  get zoom() {
    return +(this.getAttribute('zoom') || 0);
  }

  connectedCallback() {
    if (this._map) {
      return;
    }
    // Focusable so keyboard shortcuts (context menu, history) reach the viewer.
    if (!this.hasAttribute('tabindex')) {
      this.setAttribute('tabindex', '0');
    }
    this._setLocale();
    this._initShadowRoot();
    this._createMap();
    this._resolveReady(this._map);
  }

  disconnectedCallback() {
    if (this._map) {
      document.removeEventListener(
        'fullscreenchange',
        this._onFullscreenChange
      );
      this._contextMenu?.destroy();
      this._contextMenu = null;
      this._featureIndex?.destroy();
      this._featureIndex = null;
      this._featureInteraction?.destroy();
      this._featureInteraction = null;
      this._history?.disable();
      this._history = null;
      this._map.setTarget(null);
      this._map = null;
    }
  }

  _initShadowRoot() {
    const shadow = this.shadowRoot || this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = [
      olCss,
      layerControlCss,
      attributionControlCss,
      contextMenuCss,
      featureInteractionCss,
      // Global hidden rule (ported from MapML.js mapml.css): `!important` beats
      // author `display` rules like `.mapml-layer-item-settings > *`, which
      // otherwise reveal an empty [hidden] sublayers fieldset.
      '[hidden] { display: none !important; }',
      ':host { display: inline-block; contain: content; }',
      // Draw the keyboard focus ring on the map itself (focus lands on the
      // host), inset so it frames the viewport rather than sitting outside it.
      ':host(:focus) { outline: none; }',
      ':host(:focus-visible) .mapml-container { outline: 3px solid #1a73e8; outline-offset: -3px; }',
      '.mapml-container { position: relative; width: 100%; height: 100%; }'
    ].join('\n');
    const container = document.createElement('div');
    container.className = 'mapml-container';
    shadow.append(style, container);
    this._container = container;
  }

  _createMap() {
    if (this._map) {
      return;
    }
    const mProj = window.M[this.projection];
    const projection = getProjection(mProj);
    // View center is in the view projection's units; attributes are lon/lat.
    const center = transform(
      [this.lon, this.lat],
      'EPSG:4326',
      projection.getCode()
    );
    this._view = new View({
      projection,
      center,
      zoom: this.zoom,
      resolutions: mProj.options.resolutions
    });
    this._attributionControl = new AttributionControl({ viewer: this });
    this._map = new Map({
      target: this._container,
      view: this._view,
      // Attribution is always present (mirrors MapML.js); tile sources feed it
      // via <map-link rel="license"> extracted in map-link. The circular
      // info-outline disclosure widget starts collapsed.
      controls: [this._attributionControl],
      // Replace OpenLayers' split KeyboardPan/KeyboardZoom with a single
      // MapML.js-style handler (Shift/Ctrl+Arrow pan modifiers, whole-level
      // +/- zoom).
      interactions: defaultInteractions({ keyboard: false }).extend([
        new MapKeyboard()
      ]),
      layers: []
    });
    // Optional controls are gated on the `controls` attribute (mirrors
    // MapML.js). Attribution is sacred and lives outside this path so authors
    // cannot suppress the data-licensing UI.
    if (this.controls) {
      this._installControls();
    }
    this._history = new MapHistory(this._map);
    this._history.enable();
    this._contextMenu = new ContextMenu(this);
    this._featureInteraction = new FeatureInteraction(this);
    this._featureIndex = new FeatureIndex(this);
    // Keep the map sized to its container when entering/leaving fullscreen.
    this._onFullscreenChange = () => this._map?.updateSize();
    document.addEventListener('fullscreenchange', this._onFullscreenChange);
  }

  // Navigation history API (mirrors MapML.js's viewer back/forward/reload).
  back() {
    this._history?.back();
  }

  forward() {
    this._history?.forward();
  }

  reload() {
    this._history?.reload();
  }

  // Whether the optional controls (currently the layer control) are shown.
  // Presence of the `controls` attribute gates them, mirroring MapML.js.
  get controls() {
    return this.hasAttribute('controls');
  }
  set controls(value) {
    if (value) {
      this.setAttribute('controls', '');
    } else {
      this.removeAttribute('controls');
    }
  }

  // Flip control visibility. Mirrors MapML.js's _toggleControls (which flips
  // mapEl.controls); the attribute observer installs/uninstalls the controls.
  toggleControls() {
    this.controls = !this.controls;
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (name !== 'controls' || !this._map) {
      return;
    }
    if (oldValue === null && newValue !== null) {
      this._installControls();
    } else if (oldValue !== null && newValue === null) {
      this._uninstallControls();
    }
  }

  // Install/uninstall the optional controls. Attribution is untouched.
  _installControls() {
    if (this._layerControl) {
      return;
    }
    this._layerControl = new LayerControl(this);
    this._map.addControl(this._layerControl);
    // Keep attribution last so it follows the layer control in the tab order.
    const attrEl = this._attributionControl.element;
    attrEl.parentNode?.appendChild(attrEl);
  }
  _uninstallControls() {
    if (this._layerControl) {
      this._map.removeControl(this._layerControl);
      this._layerControl = null;
    }
  }

  // Fullscreen the whole viewer. MapML.js exposes this via Leaflet's
  // fullscreen plugin (`map.toggleFullscreen()`); OpenLayers ships no such
  // helper, so drive the standard Fullscreen API on the host element. Like
  // MapML.js there is no corner button — fullscreen is reached from the
  // context menu / keyboard only.
  toggleFullScreen() {
    if (document.fullscreenElement === this) {
      document.exitFullscreen?.();
    } else {
      this.requestFullscreen?.();
    }
  }
}

if (!customElements.get('mapml-viewer')) {
  customElements.define('mapml-viewer', HTMLMapmlViewerElement);
}
