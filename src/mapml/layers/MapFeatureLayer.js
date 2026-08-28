/**
 * `MapFeatureLayer` — the OpenLayers analog of MapML.js's
 * `src/mapml/layers/MapFeatureLayer.js` (a Leaflet `FeatureGroup`). One
 * instance per `<map-layer>` holds that layer's static `<map-feature>`
 * geometries; it is added to the layer's `ol/layer/Group` (the `_mapmlvectors`
 * member read by `HTMLLayerElement._calculateBounds`).
 *
 * Rendering is re-architected onto `ol/layer/Vector` + `ol/source/Vector`
 * (canvas) rather than Leaflet's SVG renderer. `createGeometry` mirrors the
 * upstream method name: it parses a `<map-feature>`'s `<map-geometry>` into an
 * `ol/Feature` (PCRS coordinates); `addLayer`/`removeLayer` add/remove that
 * feature and recompute `layerBounds`/`zoomBounds`.
 *
 * First slice: static features only, a single default style. Per-feature
 * styling (class -> style), interactivity, popups and a11y focus land later.
 */
import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import Feature from 'ol/Feature.js';
import Style from 'ol/style/Style.js';
import Stroke from 'ol/style/Stroke.js';
import Fill from 'ol/style/Fill.js';
import CircleStyle from 'ol/style/Circle.js';
import { parseGeometry } from '../features/parseGeometry.js';
import { toBounds as bounds } from '../geometry/Bounds.js';

// MapML.js default feature style (src/mapml/features/path.js defaults):
// #3388ff stroke, translucent fill, radius-6 point markers.
const DEFAULT_STYLE = new Style({
  stroke: new Stroke({ color: '#3388ff', width: 3 }),
  fill: new Fill({ color: 'rgba(51, 136, 255, 0.2)' }),
  image: new CircleStyle({
    radius: 6,
    stroke: new Stroke({ color: '#3388ff', width: 3 }),
    fill: new Fill({ color: 'rgba(51, 136, 255, 0.2)' })
  })
});

export class MapFeatureLayer extends VectorLayer {
  constructor(options = {}) {
    super({ source: new VectorSource(), style: DEFAULT_STYLE });
    this._projection = options.projection;
    this._mapEl = options.mapEl;
    // ol/Feature instances added via addLayer, for bounds recomputation.
    this._features = [];
  }

  // Parse a <map-feature> into an ol/Feature (PCRS coords). Mirrors the
  // upstream MapFeatureLayer.createGeometry signature.
  createGeometry(featureEl, fallbackCS) {
    const geomEl = featureEl.querySelector('map-geometry');
    if (!geomEl) return null;
    const { geometry, bounds: pcrsBounds } = parseGeometry(geomEl, {
      projection: this._projection,
      zoom: featureEl.zoom,
      fallbackCS
    });
    if (!geometry) return null;
    const olFeature = new Feature({ geometry });
    olFeature._featureEl = featureEl;
    olFeature._pcrsBounds = pcrsBounds;
    olFeature._zoomBounds = featureEl._getZoomBounds();
    return olFeature;
  }

  addLayer(olFeature) {
    this.getSource().addFeature(olFeature);
    this._features.push(olFeature);
    this._calculateLayerBounds();
    this._mapEl?._featureIndex?.scheduleRefresh();
  }

  removeLayer(olFeature) {
    this.getSource().removeFeature(olFeature);
    this._features = this._features.filter((f) => f !== olFeature);
    this._calculateLayerBounds();
    this._mapEl?._featureIndex?.scheduleRefresh();
  }

  // Union of member features' PCRS bounds + zoom bounds. Read by
  // HTMLLayerElement._calculateBounds to build the layer extent.
  _calculateLayerBounds() {
    let bnds, zoomBounds;
    for (const f of this._features) {
      if (f._pcrsBounds) {
        if (!bnds) {
          bnds = bounds(f._pcrsBounds.min, f._pcrsBounds.max);
        } else {
          bnds.extend(f._pcrsBounds);
        }
      }
      if (f._zoomBounds) {
        if (!zoomBounds) {
          zoomBounds = Object.assign({}, f._zoomBounds);
        } else {
          zoomBounds.minZoom = Math.min(zoomBounds.minZoom, f._zoomBounds.minZoom);
          zoomBounds.maxZoom = Math.max(zoomBounds.maxZoom, f._zoomBounds.maxZoom);
          zoomBounds.minNativeZoom = Math.min(
            zoomBounds.minNativeZoom,
            f._zoomBounds.minNativeZoom
          );
          zoomBounds.maxNativeZoom = Math.max(
            zoomBounds.maxNativeZoom,
            f._zoomBounds.maxNativeZoom
          );
        }
      }
    }
    this.layerBounds = bnds;
    this.zoomBounds = zoomBounds;
  }
}
