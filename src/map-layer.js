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
import {
  nextControlId,
  settingsControlSvg
} from './mapml/elementSupport/layers/layerControlUtils.js';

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

  // Build the per-layer fieldset for the layer control. Mirrors the DOM shape
  // and event handling of MapML.js's createLayerControlForLayer.js (checkbox ->
  // visibility, remove, settings toggle, opacity, nested extents). Legend
  // links, alternate styles, disabled state and drag-reorder are deferred.
  getLayerControlHTML(locale) {
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'mapml-layer-item';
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
      // Reflecting `checked` toggles group visibility via
      // attributeChangedCallback; `map-change` is the user-interaction signal
      // (MapML.js's changeCheck contract), distinct from programmatic writes.
      this.checked = checkbox.checked;
      this.dispatchEvent(new CustomEvent('map-change'));
    });
    toggleLabel.appendChild(checkbox);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'mapml-layer-item-name';
    const nameId = `mapml-layer-item-name-${nextControlId()}`;
    nameSpan.id = nameId;
    // textContent (not innerHTML) so a malicious label can't inject markup.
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
    removeBtn.title = locale.lmRemoveLayer;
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
    settingsBtn.title = locale.lmLayerSettings;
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
    opacityDetails.className = 'mapml-layer-item-opacity mapml-control-layers';
    settings.appendChild(opacityDetails);

    const opacitySummary = document.createElement('summary');
    opacitySummary.textContent = locale.lcOpacity;
    const summaryId = `mapml-layer-item-opacity-${nextControlId()}`;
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

    // Grouped extents (sublayers) fieldset
    const extentsFieldset = document.createElement('fieldset');
    extentsFieldset.className = 'mapml-layer-grouped-extents';
    extentsFieldset.setAttribute('aria-label', 'Sublayers');
    let visibleExtentCount = 0;
    for (const ext of this.querySelectorAll(':scope > map-extent')) {
      if (ext.hasAttribute('hidden')) {
        continue;
      }
      extentsFieldset.appendChild(ext.getLayerControlHTML(locale));
      visibleExtentCount += 1;
    }
    if (visibleExtentCount === 0) {
      extentsFieldset.setAttribute('hidden', '');
    }
    settings.appendChild(extentsFieldset);

    return fieldset;
  }
}
