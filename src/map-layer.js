/**
 * `<map-layer>` — a named, toggleable layer. Named `HTMLLayerElement` to match
 * MapML.js, where a `<map-layer>` *is* a Leaflet `LayerGroup`; here it owns an
 * `ol/layer/Group` added to the map. Child `<map-extent>` groups and tile
 * layers are pushed into it in DOM order (index === render z-order).
 *
 * `checked` drives group visibility; `label`/`hidden`/`opacity` are carried for
 * the layer control ported in a later phase.
 */
import LayerGroup from 'ol/layer/Group.js';

export class HTMLLayerElement extends HTMLElement {
  static get observedAttributes() {
    return ['label', 'checked', 'hidden', 'opacity'];
  }

  get label() {
    return this.getAttribute('label') || '';
  }

  get checked() {
    return this.hasAttribute('checked');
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
  }

  disconnectedCallback() {
    if (this._layerGroup && this._viewer?.map) {
      this._viewer.map.removeLayer(this._layerGroup);
    }
    this._layerGroup = null;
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
}
