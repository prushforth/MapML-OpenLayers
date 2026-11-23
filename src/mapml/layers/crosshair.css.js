/**
 * Stylesheet for the {@link Crosshair}, ported 1:1 from MapML.js's
 * src/mapml.css (`.mapml-crosshair`), positioned against the OL viewport the
 * crosshair is appended to, plus `pointer-events: none` (as the feature index
 * box has) so it never takes a click meant for the map. Its hiding is the
 * `[hidden]` rule in the viewer's shadow styles.
 */
export const crosshairCss = /* css */ `
.mapml-crosshair {
  margin: -36px 0 0 -36px;
  width: 72px;
  height: 72px;
  left: 50%;
  top: 50%;
  position: absolute;
  z-index: 10000;
  pointer-events: none;
}
`;
