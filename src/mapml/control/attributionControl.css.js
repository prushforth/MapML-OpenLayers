/**
 * Attribution-control stylesheet.
 *
 * Restyles OpenLayers' `.ol-attribution` toggle into MapML.js's circular
 * info-outline disclosure button (ported from MapML-MapLibre's
 * `iconOverrides.css.ts`, itself verbatim from MapML.js's
 * `AttributionButton`). The button is a 30 × 30 white circle with the
 * Material Design info-outline glyph; the OL expand/collapse label spans
 * are hidden so only the icon shows in both states.
 */
export const attributionControlCss = /* css */ `
.ol-attribution {
  font-family: 'Helvetica Neue', Arial, Helvetica, sans-serif;
  font-size: 12px;
}

/* Collapsed: the whole control is just the circular button — strip OL's
   rounded-rectangle container so its corners are fully round. */
.ol-attribution.ol-collapsed {
  background: transparent;
  border-radius: 50%;
}

/* Expanded: a tall white pill (MapML.js uses border-radius: 1.5em on a
   30px-min-height bar, so the rounded right end wraps the info circle). */
.ol-attribution:not(.ol-collapsed) {
  border-radius: 1.5em;
  min-height: 30px;
}

.ol-attribution button {
  background-color: #fff;
  /* MapML.js info-outline glyph (Material Design), baked to #000 fill. */
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%23000'%3E%3Cpath d='M0 0h24v24H0V0z' fill='none'/%3E%3Cpath d='M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: center;
  background-size: 24px 24px;
  border-radius: 50%;
  width: 30px;
  height: 30px;
}

/* Hide the (emptied) OL expand/collapse label spans — the icon is the button. */
.ol-attribution button span {
  display: none;
}

/* Separate entries with a pipe (MapML.js / MapLibre parity); OL defaults to a
   plain space. */
.ol-attribution ul li:not(:last-child)::after {
  content: ' | ';
}

/* OpenLayers brand mark sized inline in the openlayers.org attribution link. */
img.mapml-ol-logo {
  height: 16px;
  width: auto;
  vertical-align: middle;
  margin-right: 2px;
}

/* W3C Community Group badge aligned with its adjacent text. */
img.mapml-cg-logo {
  vertical-align: middle;
}
`;
