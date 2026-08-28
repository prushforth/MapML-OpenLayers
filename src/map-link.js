/**
 * `<map-link>` — Phase 1 supports `rel="tile" type="image/*"` inside a
 * `<map-extent>`. Named `HTMLLinkElement` to match MapML.js (module-scoped,
 * deliberately shadowing the built-in interface).
 *
 * It rewrites the author's `tref` variable names to OpenLayers `{x}/{y}/{z}`
 * tokens (using the sibling `<map-input>` axis/type metadata) and adds an
 * `ol/layer/Tile` backed by the projection + tile grid derived from the
 * `M[projection]` tables. Other `rel` values are recognised but no-ops.
 */
/* global M */
import TileLayer from 'ol/layer/Tile.js';
import XYZ from 'ol/source/XYZ.js';

import { getProjection, getTileGrid } from './mapml/geo/crs/olcrs.js';
import { Util } from './mapml/utils/Util.js';
import { toBounds as bounds } from './mapml/geometry/Bounds.js';
import { toPoint as point } from './mapml/geometry/Point.js';

const RASTER_IMAGE_TYPES = /^image\/(png|jpeg|jpg|webp|gif|avif|\*)$/i;

export class HTMLLinkElement extends HTMLElement {
  static get observedAttributes() {
    return ['rel', 'tref', 'type'];
  }

  get rel() {
    return (this.getAttribute('rel') || '').toLowerCase();
  }
  get tref() {
    return this.getAttribute('tref') || '';
  }
  get type() {
    return this.getAttribute('type') || '';
  }

  connectedCallback() {
    this._viewer = this.closest('mapml-viewer');
    this._extent = this.closest('map-extent');
    if (this._extent) {
      this._initTemplateVars();
    }
    void this._apply();
  }

  disconnectedCallback() {
    if (this._layer && this._targetCollection) {
      this._targetCollection.remove(this._layer);
    }
    this._layer = null;
    this._targetCollection = null;
  }

  async _apply() {
    if (this.rel !== 'tile') {
      return;
    }
    if (!RASTER_IMAGE_TYPES.test(this.type)) {
      console.warn(
        `<map-link rel="tile">: unsupported type ${JSON.stringify(this.type)}.`
      );
      return;
    }
    if (!this.tref || !this._extent || !this._viewer) {
      return;
    }

    const viewer = this._viewer;
    await viewer.whenReady();
    if (!this.isConnected) {
      return;
    }

    const mProj = window.M[viewer.projection];
    // DOM-order z-index among the renderable links in this extent, matching
    // MapML.js: Array.from(parentExtent.querySelectorAll(...)).indexOf(this).
    this.zIndex = Array.from(
      this._extent.querySelectorAll(
        'map-link[rel=image],map-link[rel=tile],map-link[rel=features]'
      )
    ).indexOf(this);
    const source = new XYZ({
      projection: getProjection(mProj),
      tileGrid: getTileGrid(mProj),
      url: this._toOLTemplate(this.tref, this._extent.getInputs()),
      attributions: this._attribution()
    });
    const layerOptions = { source };
    // Constrain display zoom + geographic extent from the extent's derived
    // bounds, mirroring MapML.js's TemplatedTileLayer (zoomBounds -> GridLayer
    // min/maxZoom; extentBounds -> visibility). OL's layer minZoom is
    // exclusive, so subtract 1 to keep the inclusive MapML minZoom visible.
    if (this._templateVars) {
      const zoomBounds = this.getZoomBounds();
      const extentBounds = this.getBounds();
      layerOptions.minZoom = zoomBounds.minZoom - 1;
      layerOptions.maxZoom = zoomBounds.maxZoom;
      layerOptions.extent = [
        extentBounds.min.x,
        extentBounds.min.y,
        extentBounds.max.x,
        extentBounds.max.y
      ];
    }
    this._layer = new TileLayer(layerOptions);
    // Render order is driven by zIndex, mirroring MapML.js's `zIndex: this.zIndex`.
    this._layer.setZIndex(this.zIndex);
    // Nest inside the extent's ol/layer/Group (in DOM order), not the map root.
    this._targetCollection = this._extent.getLayerGroup().getLayers();
    this._targetCollection.push(this._layer);
  }

  // Rewrite author tref variables to OL {x}/{y}/{z} using the input metadata.
  _toOLTemplate(tref, inputs) {
    let url = tref;
    for (const input of inputs) {
      const token = `{${input.name}}`;
      if (input.type === 'zoom') {
        url = url.replaceAll(token, '{z}');
      } else if (input.axis === 'column') {
        url = url.replaceAll(token, '{x}');
      } else if (input.axis === 'row') {
        url = url.replaceAll(token, '{y}');
      }
    }
    return url;
  }

  // Build attribution HTML from the owning layer's `<map-link rel="license">`
  // children. MapML conveys attribution through license links (per the
  // `<map-link>` spec) rather than an `attribution=` attribute. Multiple
  // license links are joined with `; `.
  _attribution() {
    const layer = this.closest('map-layer');
    if (!layer) {
      return undefined;
    }
    const parts = [];
    for (const child of layer.children) {
      if (child.tagName.toLowerCase() !== 'map-link') {
        continue;
      }
      if ((child.getAttribute('rel') || '').toLowerCase() !== 'license') {
        continue;
      }
      const title = child.getAttribute('title') || '';
      const href = child.getAttribute('href') || '';
      if (!title && !href) {
        continue;
      }
      parts.push(formatLicenseLink(title, href));
    }
    return parts.length > 0 ? parts.join('; ') : undefined;
  }

  // Scoped port of MapML.js map-link.js _initTemplateVars: associates the
  // <map-input>/<map-select> variables referenced by tref (plus the extent's
  // zoom input) to this link. The full URL/template/step/inputsReady fields are
  // built separately by _toOLTemplate, so only the bounds-relevant fields
  // (values, zoom, projection) are populated here.
  _initTemplateVars() {
    var varNamesRe = new RegExp('(?:{)(.*?)(?:})', 'g'),
      zoomInput = this.parentElement.querySelector('map-input[type="zoom" i]'),
      includesZoom = false,
      linkedZoomInput;

    var template = this.tref;
    this.zoomInput = zoomInput;

    var v,
      vcount = template.match(varNamesRe) || [],
      inputs = [];
    while ((v = varNamesRe.exec(template)) !== null) {
      let varName = v[1],
        inp = this.parentElement.querySelector(
          'map-input[name=' + varName + '],map-select[name=' + varName + ']'
        );
      if (inp) {
        inputs.push(inp);
        if (
          inp.hasAttribute('type') &&
          inp.getAttribute('type').toLowerCase() === 'zoom'
        ) {
          linkedZoomInput = inp;
          includesZoom = true;
        }
      }
    }
    if (template && vcount.length === inputs.length) {
      if (!includesZoom && zoomInput) {
        inputs.push(zoomInput);
        linkedZoomInput = zoomInput;
      }
      this._templateVars = {
        values: inputs,
        zoom: linkedZoomInput,
        projection: this.parentElement.units
      };
    }
  }

  getZoomBounds() {
    return this._getZoomBounds(this._templateVars.zoom);
  }

  getBounds() {
    let template = this._templateVars;
    let inputs = template.values,
      projection = this.parentElement.units,
      boundsUnit = {};
    boundsUnit.name = M.FALLBACK_CS;
    let bnds = M[projection].options.crs.tilematrix.bounds(0),
      locInputs = false;
    for (let i = 0; i < inputs.length; i++) {
      if (inputs[i].getAttribute('type') === 'location') {
        if (!inputs[i].getAttribute('max') || !inputs[i].getAttribute('min'))
          continue;
        let max = +inputs[i].getAttribute('max'),
          min = +inputs[i].getAttribute('min');
        switch (inputs[i].getAttribute('axis').toLowerCase()) {
          case 'x':
          case 'longitude':
          case 'column':
          case 'easting':
            boundsUnit.name = Util.axisToCS(
              inputs[i].getAttribute('axis').toLowerCase()
            );
            bnds.min.x = min;
            bnds.max.x = max;
            boundsUnit.horizontalAxis = inputs[i]
              .getAttribute('axis')
              .toLowerCase();
            break;
          case 'y':
          case 'latitude':
          case 'row':
          case 'northing':
            boundsUnit.name = Util.axisToCS(
              inputs[i].getAttribute('axis').toLowerCase()
            );
            bnds.min.y = min;
            bnds.max.y = max;
            boundsUnit.verticalAxis = inputs[i]
              .getAttribute('axis')
              .toLowerCase();
            break;
          default:
            break;
        }
      }
    }
    if (
      boundsUnit.horizontalAxis &&
      boundsUnit.verticalAxis &&
      ((boundsUnit.horizontalAxis === 'x' && boundsUnit.verticalAxis === 'y') ||
        (boundsUnit.horizontalAxis === 'longitude' &&
          boundsUnit.verticalAxis === 'latitude') ||
        (boundsUnit.horizontalAxis === 'column' &&
          boundsUnit.verticalAxis === 'row') ||
        (boundsUnit.horizontalAxis === 'easting' &&
          boundsUnit.verticalAxis === 'northing'))
    ) {
      locInputs = true;
    }
    if (locInputs) {
      let zoomValue = this._templateVars.zoom?.hasAttribute('value')
        ? +this._templateVars.zoom.getAttribute('value')
        : 0;
      bnds = Util.boundsToPCRSBounds(
        bnds,
        zoomValue,
        projection,
        boundsUnit.name
      );
    } else if (!locInputs) {
      bnds = this.getFallbackBounds(projection);
    }
    return bnds;
  }
  getFallbackBounds(projection) {
    let bnds;

    let zoom = 0;
    let metaExtent = this.parentElement.getMeta('extent');
    if (metaExtent) {
      let content = Util._metaContentToObject(
          metaExtent.getAttribute('content')
        ),
        cs;

      zoom = content.zoom || zoom;

      let metaKeys = Object.keys(content);
      for (let i = 0; i < metaKeys.length; i++) {
        if (!metaKeys[i].includes('zoom')) {
          cs = Util.axisToCS(metaKeys[i].split('-')[2]);
          break;
        }
      }
      let axes = Util.csToAxes(cs);
      bnds = Util.boundsToPCRSBounds(
        bounds(
          point(
            +content[`top-left-${axes[0]}`],
            +content[`top-left-${axes[1]}`]
          ),
          point(
            +content[`bottom-right-${axes[0]}`],
            +content[`bottom-right-${axes[1]}`]
          )
        ),
        zoom,
        projection,
        cs
      );
    } else {
      let crs = M[projection];
      bnds = crs.options.crs.pcrs.bounds;
    }
    return bnds;
  }
  /**
   * Return BOTH min/max(Display)Zoom AND min/maxNativeZoom which
   * are options that can be passed to GridLayer...
   * https://leafletjs.com/reference.html#gridlayer-minzoom
   *
   * @param {Object} zoomInput - is an element reference to a map-input[type=zoom]
   * @returns {Object} - returns {minZoom: n,maxZoom: n,minNativeZoom: n,maxNativeZoom: n}
   */
  _getZoomBounds(zoomInput) {
    // native variables should ONLY come from map-input min/max attributes
    // BUT they should fall back to map-meta or projection values for min/max (display) zoom
    // display zoom variables should be EQUAL to native unless specified differently
    // via map-meta name=zoom
    // in particular minNativeZoom being > minZoom can be problematic because
    // you fetch tiles at larger scales (i.e. many many small tiles) and render
    // them at smaller scale (i.e. little postage stamps), which can freez your
    // browser and bury a tile cache in requests, getting you banned/blocked
    //
    // minZoom = map-meta name=zoom min || input type=zoom min || projection minZoom
    // minNativeZoom = input type=zoom min || minZoom
    // maxZoom = map-meta name=zoom max || input type=zoom max || projection maxZoom
    // maxNativeZoom = input type=zoom max || maxZoom

    let zoomBounds = {};
    // search document from here up, using closest source of zoom bounds info
    let meta = this.parentElement.getMeta('zoom');
    let metaMin = meta
      ? +Util._metaContentToObject(meta.getAttribute('content'))?.min
      : null;
    zoomBounds.minZoom =
      metaMin || (zoomInput ? +zoomInput.getAttribute('min') : 0);
    zoomBounds.minNativeZoom = zoomInput
      ? +zoomInput.getAttribute('min')
      : zoomBounds.minZoom;
    let metaMax = meta
      ? +Util._metaContentToObject(meta.getAttribute('content'))?.max
      : null;
    zoomBounds.maxZoom =
      metaMax ||
      (zoomInput
        ? +zoomInput.getAttribute('max')
        : M[this.parentElement.units].options.resolutions.length - 1);
    zoomBounds.maxNativeZoom = zoomInput
      ? +zoomInput.getAttribute('max')
      : zoomBounds.maxZoom;

    return zoomBounds;
  }
}

function formatLicenseLink(title, href) {
  const text = escapeHtml(title || href);
  if (!href) {
    return text;
  }
  return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${text}</a>`;
}

function escapeHtml(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
