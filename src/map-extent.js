/**
 * `<map-extent>` — groups the `<map-input>` variables and the `<map-link>` that
 * references them. Named `HTMLExtentElement` to match MapML.js, where each
 * `<map-extent>` *is* a Leaflet `LayerGroup`; here it owns a nested
 * `ol/layer/Group` pushed into its parent `<map-layer>`'s group in DOM order.
 *
 * `checked` drives the extent group's visibility; `units` names the tiled CRS.
 */
import LayerGroup from 'ol/layer/Group.js';
import { calculatePosition } from './mapml/elementSupport/layers/calculatePosition.js';

export class HTMLExtentElement extends HTMLElement {
  static get observedAttributes() {
    return ['units', 'checked', 'hidden'];
  }

  get units() {
    return this.getAttribute('units') || '';
  }

  get checked() {
    return this.hasAttribute('checked');
  }

  // DOM-order z-index within the parent layer group (each extent is unique).
  get position() {
    return calculatePosition(this);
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
    if (this._extentGroup && this._parentCollection) {
      this._parentCollection.remove(this._extentGroup);
    }
    this._extentGroup = null;
    this._parentCollection = null;
  }

  // Live list of the child <map-input> elements declaring tref variables.
  getInputs() {
    return Array.from(this.querySelectorAll(':scope > map-input'));
  }

  // Lazily create the extent group and nest it in the parent layer's group
  // (or the map root when used directly under the viewer).
  getLayerGroup() {
    if (this._extentGroup) {
      return this._extentGroup;
    }
    this._viewer = this._viewer || this.closest('mapml-viewer');
    const layerEl = this.closest('map-layer');
    this._parentCollection = layerEl
      ? layerEl.getLayerGroup().getLayers()
      : this._viewer.map.getLayers();
    this._extentGroup = new LayerGroup({ layers: [], visible: this.checked });
    // Render order is driven by zIndex (DOM position), mirroring MapML.js's
    // `zIndex: this.position` / `_extentLayer.setZIndex(this.position)`.
    this._extentGroup.setZIndex(this.position);
    this._parentCollection.push(this._extentGroup);
    return this._extentGroup;
  }
}
