/**
 * `<map-extent>` — groups the `<map-input>` variables and the `<map-link>` that
 * references them. Named `HTMLExtentElement` to match MapML.js, where each
 * `<map-extent>` *is* a Leaflet `LayerGroup`; here it owns a nested
 * `ol/layer/Group` pushed into its parent `<map-layer>`'s group in DOM order.
 *
 * `checked` drives the extent group's visibility; `units` names the tiled CRS.
 * The layer-control sub-fieldset is built by `getLayerControlHTML()` (ported
 * from MapML.js's createLayerControlForExtent.js).
 */
import LayerGroup from 'ol/layer/Group.js';
import { calculatePosition } from './mapml/elementSupport/layers/calculatePosition.js';
import { createLayerControlForExtent } from './mapml/elementSupport/extents/createLayerControlForExtent.js';

export class HTMLExtentElement extends HTMLElement {
  static get observedAttributes() {
    return ['units', 'checked', 'hidden'];
  }

  constructor() {
    super();
    this._settingsExpanded = false;
  }

  get units() {
    return this.getAttribute('units') || '';
  }

  // Extent name shown in the layer control (falls back to the projection name).
  get label() {
    return this.getAttribute('label') || this.units;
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
      this._extentGroup?.setVisible(this.checked);
    }
  }

  // Reflect opacity to the extent group (called by the opacity slider).
  setOpacity(value) {
    this._extentGroup?.setOpacity(Number(value));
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
    // Rebuild the layer control so this extent appears as a sublayer.
    this._viewer.dispatchEvent(new CustomEvent('mapml:layerschanged'));
  }

  disconnectedCallback() {
    if (this._extentGroup && this._parentCollection) {
      this._parentCollection.remove(this._extentGroup);
    }
    this._extentGroup = null;
    this._parentCollection = null;
    this._viewer?.dispatchEvent(new CustomEvent('mapml:layerschanged'));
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

  // Build the per-extent sub-fieldset for the layer control. Delegates to the
  // ported createLayerControlForExtent.js builder (kept standalone to diff 1:1
  // against MapML.js).
  getLayerControlHTML(locale) {
    return createLayerControlForExtent(this, locale);
  }
}
