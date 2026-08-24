/**
 * `<map-layer>` — a named, toggleable layer. Named `HTMLLayerElement` to match
 * MapML.js, where a `<map-layer>` *is* a Leaflet `LayerGroup`; here it owns an
 * `ol/layer/Group` added to the map. Child `<map-extent>` groups and tile
 * layers are pushed into it in DOM order (index === render z-order).
 *
 * `checked` drives group visibility; `opacity` drives group opacity. The layer
 * control markup/events are built by `getLayerControlHTML()` (ported from
 * MapML.js's createLayerControlForLayer.js).
 */
import LayerGroup from 'ol/layer/Group.js';
import { createLayerControlForLayer } from './mapml/elementSupport/layers/createLayerControlForLayer.js';

export class HTMLLayerElement extends HTMLElement {
  static get observedAttributes() {
    return ['label', 'checked', 'hidden', 'opacity'];
  }

  constructor() {
    super();
    this._settingsExpanded = false;
  }

  get label() {
    return this.getAttribute('label') || '';
  }

  get checked() {
    return this.hasAttribute('checked');
  }
  set checked(value) {
    if (value) {
      this.setAttribute('checked', '');
    } else {
      this.removeAttribute('checked');
    }
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue) {
      return;
    }
    if (name === 'checked') {
      this._layerGroup?.setVisible(this.checked);
    } else if (name === 'opacity' && newValue !== null) {
      this._layerGroup?.setOpacity(Number(newValue));
    }
  }

  // Reflect opacity to the group (called by the layer-control opacity slider).
  setOpacity(value) {
    this.setAttribute('opacity', String(value));
    this._layerGroup?.setOpacity(Number(value));
  }

  async connectedCallback() {
    this._viewer = this.closest('mapml-viewer');
    if (!this._viewer) {
      return;
    }
    await this._viewer.whenReady();
    if (!this.isConnected) {
      return;
    }
    this.getLayerGroup();
    this._notifyLayersChanged();
  }

  disconnectedCallback() {
    if (this._layerGroup && this._viewer?.map) {
      this._viewer.map.removeLayer(this._layerGroup);
    }
    this._layerGroup = null;
    this._notifyLayersChanged();
  }

  _notifyLayersChanged() {
    this._viewer?.dispatchEvent(new CustomEvent('mapml:layerschanged'));
  }

  // Lazily create the group (and attach it to the map) so descendants can
  // obtain it regardless of custom-element upgrade order.
  getLayerGroup() {
    if (this._layerGroup) {
      return this._layerGroup;
    }
    this._viewer = this._viewer || this.closest('mapml-viewer');
    this._layerGroup = new LayerGroup({ layers: [], visible: this.checked });
    this._viewer.map.addLayer(this._layerGroup);
    return this._layerGroup;
  }

  // Build the per-layer fieldset for the layer control. Delegates to the
  // ported createLayerControlForLayer.js builder (kept standalone to diff 1:1
  // against MapML.js).
  getLayerControlHTML(locale) {
    return createLayerControlForLayer(this, locale);
  }
}
