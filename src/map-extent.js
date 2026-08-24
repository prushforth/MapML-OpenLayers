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
import {
  nextControlId,
  settingsControlSvg
} from './mapml/elementSupport/layers/layerControlUtils.js';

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

  // Build the per-extent sub-fieldset for the layer control. Mirrors the DOM
  // shape and event handling of MapML.js's createLayerControlForExtent.js
  // (checkbox -> visibility, remove, settings toggle, opacity).
  getLayerControlHTML(locale) {
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'mapml-layer-extent';
    fieldset.setAttribute('aria-grabbed', 'false');

    const properties = document.createElement('div');
    properties.className = 'mapml-layer-item-properties';
    fieldset.appendChild(properties);

    const settings = document.createElement('div');
    settings.className = 'mapml-layer-item-settings';
    settings.hidden = !this._settingsExpanded;
    fieldset.appendChild(settings);

    // Toggle: checkbox + name
    const toggleLabel = document.createElement('label');
    toggleLabel.className = 'mapml-layer-item-toggle';
    properties.appendChild(toggleLabel);

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'leaflet-control-layers-selector';
    checkbox.checked = this.checked;
    checkbox.addEventListener('change', () => {
      this.checked = checkbox.checked;
      this.dispatchEvent(new CustomEvent('map-change'));
    });
    toggleLabel.appendChild(checkbox);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'mapml-extent-item-name';
    const nameId = `mapml-extent-item-name-${nextControlId()}`;
    nameSpan.id = nameId;
    nameSpan.textContent = this.label;
    fieldset.setAttribute('aria-labelledby', nameId);
    toggleLabel.appendChild(nameSpan);

    // Controls: remove + settings buttons
    const controls = document.createElement('div');
    controls.className = 'mapml-layer-item-controls';
    properties.appendChild(controls);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'mapml-layer-item-remove-control mapml-button';
    removeBtn.title = locale.lmRemoveExtent;
    removeBtn.innerHTML = "<span aria-hidden='true'>&#10005;</span>";
    removeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.remove();
    });
    controls.appendChild(removeBtn);

    const settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.className = 'mapml-layer-item-settings-control mapml-button';
    settingsBtn.title = locale.lmExtentSettings;
    settingsBtn.setAttribute('aria-expanded', String(this._settingsExpanded));
    const iconHost = document.createElement('span');
    iconHost.className = 'mapml-button-icon';
    iconHost.setAttribute('aria-hidden', 'true');
    iconHost.appendChild(settingsControlSvg());
    settingsBtn.appendChild(iconHost);
    settingsBtn.addEventListener('click', () => {
      const willOpen = Boolean(settings.hidden);
      settings.hidden = !willOpen;
      this._settingsExpanded = willOpen;
      settingsBtn.setAttribute('aria-expanded', String(willOpen));
    });
    controls.appendChild(settingsBtn);

    // Opacity control
    const opacityDetails = document.createElement('details');
    opacityDetails.className = 'mapml-layer-item-details mapml-control-layers';
    settings.appendChild(opacityDetails);

    const opacitySummary = document.createElement('summary');
    opacitySummary.textContent = locale.lcOpacity;
    const summaryId = `mapml-extent-item-opacity-${nextControlId()}`;
    opacitySummary.id = summaryId;
    opacityDetails.appendChild(opacitySummary);

    const opacitySlider = document.createElement('input');
    opacitySlider.type = 'range';
    opacitySlider.min = '0';
    opacitySlider.max = '1';
    opacitySlider.step = '0.1';
    opacitySlider.value = String(this.getLayerGroup().getOpacity());
    opacitySlider.setAttribute('aria-labelledby', summaryId);
    opacitySlider.addEventListener('input', () => {
      this.setOpacity(Number(opacitySlider.value));
    });
    opacityDetails.appendChild(opacitySlider);

    return fieldset;
  }
}
