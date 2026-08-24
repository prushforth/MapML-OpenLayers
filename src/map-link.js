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
import TileLayer from 'ol/layer/Tile.js';
import XYZ from 'ol/source/XYZ.js';

import { getProjection, getTileGrid } from './mapml/geo/crs/olcrs.js';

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
    this._layer = new TileLayer({ source });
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
