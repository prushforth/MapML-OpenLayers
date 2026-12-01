/**
 * `TemplatedTileLayer` — the OpenLayers analog of the `text/mapml` branch of
 * MapML.js `src/mapml/layers/TemplatedTileLayer.js`. It backs a
 * `<map-link rel="tile" type="text/mapml">`: unlike a raster tile link (whose
 * `tref` resolves to an image), each tile URL here resolves to a per-tile MapML
 * DOCUMENT. A tile document typically carries one or more
 * `<map-tile col row zoom src>` raster runs PLUS the `<map-feature>`s clipped to
 * that tile — GeoServer's `mapmlusetiles:true;mapmlusefeatures:true` output is
 * the canonical case.
 *
 * MapML.js fetches the document inside Leaflet's `createTile` and paints the
 * result into that tile's own SVG (`_fetchTile` -> `_createFeatures`). OL has no
 * per-tile DOM hook, and its tile cache would serve a revisited cell from bytes
 * without re-invoking any loader (a trap the MapLibre port hit: harvested
 * features vanished on pan-back). So this controller OWNS the loop instead: on
 * every `moveend` it enumerates the tile coords covering the view at the
 * template's tilematrix zoom, fetches + parses each document (memoised), and
 * grafts the results into the LINK's shadow root in tile order. The grafted
 * elements render themselves through exactly the same path as a
 * `rel="features"` response, so tile runs, feature runs, the position-keyed
 * `_layerRegistry`, author styles and feature interaction all come for free.
 *
 * Per-tile URLs are built with the owning `<map-link>`'s `_tileUrl`, so both
 * `tref` shapes work: WMTS `{z}`/`{x}`/`{y}` tilematrix tokens and the
 * WMS-GetMap per-tile `{bbox}` corner tokens.
 */
import { getIntersection, isEmpty } from 'ol/extent.js';
import { TemplatedFeaturesOrTilesLayer } from './TemplatedFeaturesOrTilesLayer.js';
import { getTileGrid } from '../geo/crs/olcrs.js';
import { roundedZoom } from './MapTileLayer.js';

// Upper bound on parsed tile documents kept for replay, and on the number of
// cells fetched for one view. The first keeps a long pan session from pinning
// unbounded memory; the second stops a mis-declared extent from melting the
// network. Both mirror the bounds the MapLibre port settled on.
const MAX_CACHED_DOCS = 256;
const MAX_TILES_PER_VIEW = 128;

export class TemplatedTileLayer extends TemplatedFeaturesOrTilesLayer {
  constructor(linkEl, templateVars, options) {
    super(linkEl, templateVars, options);
    this._tileGrid = getTileGrid(window.M[options.projection]);
    this._tileVars = linkEl._setUpTileTemplateVars(templateVars);
    // 'z/x/y' -> Promise<Document|null>, shared by every graft of that cell.
    this._docCache = new Map();
  }

  // The tilematrix zoom to request. OL's view zoom is continuous, so take the
  // level a MapTileLayer draws at this resolution (the documents' <map-tile>s
  // are drawn only there), then clamp into the template's declared zoom range.
  _tileZoom() {
    const view = this._map.getView();
    const z = this._tileGrid.getZForResolution(
      view.getResolution(),
      roundedZoom
    );
    return Math.min(
      Math.max(z, this.zoomBounds.minZoom),
      this.zoomBounds.maxZoom
    );
  }

  // Row-major list of `[z, x, y]` covering the view, clipped to the template's
  // declared extent so out-of-extent cells are never requested. (The MapLibre
  // port omitted this clamp and drew a halo of out-of-extent features.)
  _visibleTileCoords() {
    const z = this._tileZoom();
    const view = this._map.getView();
    const viewExtent = view.calculateExtent(this._map.getSize());
    const extent = getIntersection(viewExtent, [
      this.extentBounds.min.x,
      this.extentBounds.min.y,
      this.extentBounds.max.x,
      this.extentBounds.max.y
    ]);
    if (isEmpty(extent)) return [];
    const range = this._tileGrid.getTileRangeForExtentAndZ(extent, z);
    const coords = [];
    for (let y = range.minY; y <= range.maxY; y++) {
      for (let x = range.minX; x <= range.maxX; x++) {
        if (coords.length >= MAX_TILES_PER_VIEW) return coords;
        coords.push([z, x, y]);
      }
    }
    return coords;
  }

  // Fetch + parse one tile's MapML document, memoised per cell so a revisited
  // view replays the parse instead of refetching. Never rejects: a failed cell
  // simply contributes nothing.
  _fetchTileDoc(tileCoord) {
    const [z, x, y] = tileCoord;
    const key = `${z}/${x}/${y}`;
    const cached = this._docCache.get(key);
    if (cached) return cached;
    const url = this._linkEl._tileUrl(this._tileVars, tileCoord, this._tileGrid);
    const pending = fetch(url, {
      redirect: 'follow',
      headers: new Headers({ Accept: 'text/mapml' })
    })
      .then((response) => (response.ok ? response.text() : null))
      .then((text) => {
        if (text === null) return null;
        const doc = new DOMParser().parseFromString(text, 'application/xml');
        return doc.querySelector('parsererror') ? null : doc;
      })
      .catch((error) => {
        console.log(error);
        return null;
      });
    if (this._docCache.size >= MAX_CACHED_DOCS) {
      this._docCache.delete(this._docCache.keys().next().value);
    }
    this._docCache.set(key, pending);
    return pending;
  }

  // @override — one fetch PER TILE instead of one per view.
  async _load() {
    const token = (this._loadToken = (this._loadToken || 0) + 1);
    this._clear();
    if (!this.isVisible()) {
      return;
    }
    const coords = this._visibleTileCoords();
    const docs = await Promise.all(
      coords.map((coord) => this._fetchTileDoc(coord))
    );
    // A newer _load began while these were in flight; its own graft owns the
    // shadow root now (same staleness guard as the reference controller).
    if (token !== this._loadToken) {
      return;
    }
    let grafted = 0;
    for (const doc of docs) {
      if (!doc) continue;
      // Only the first document contributes <map-meta> (cs/projection/zoom are
      // per-document constants; map-feature reads the first match anyway).
      this._graft(doc, { includeMeta: grafted === 0, clone: true });
      grafted++;
    }
  }

  destroy() {
    super.destroy();
    this._docCache.clear();
  }
}
