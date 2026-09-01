/**
 * Stylesheet for the {@link FeatureIndexControl} top-right megaphone button.
 * Sized 40x40 with a 24px glyph to match the other controls. Icon is Material
 * Symbols `campaign` (Apache-2.0, https://fonts.google.com/icons), inlined as a
 * URL-encoded `data:` background-image so nothing ships separately. Position +
 * icon copied from MapML-MapLibre's featureIndexControl.css.
 */

// Material Symbols `campaign` (megaphone).
const CAMPAIGN_SVG_URL =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 -960 960 960' fill='%231f1f1f'%3E%3Cpath d='M720-440v-80h160v80H720Zm48 280-128-96 48-64 128 96-48 64Zm-80-480-48-64 128-96 48 64-128 96ZM200-200v-160h-40q-33 0-56.5-23.5T80-440v-80q0-33 23.5-56.5T160-600h160l200-120v480L320-360h-40v160h-80Zm240-182v-196l-98 58H160v80h182l98 58Zm120 36v-268q27 24 43.5 58.5T620-480q0 41-16.5 75.5T560-346ZM300-480Z'/%3E%3C/svg%3E\")";

export const featureIndexControlCss = /* css */ `
.mapml-feature-index-button {
  /* Stacked below the top-right layer control (0.5em + its 40px pill + gap) so
     the two don't overlap and intercept each other's pointer events. */
  top: calc(.5em + 48px);
  right: .5em;
  /* Match the layer control's box model exactly. As an .ol-control this element
     otherwise inherits ol.css's 2px padding + translucent background and loses
     the border/shadow, so it looks different from and sits misaligned with the
     layer control pill above it. font-size must match too: 'right: .5em'
     resolves against the element's own font-size (16px inherited vs the layer
     control's 12px), which otherwise offsets the right edge by 2px. */
  font-size: 12px;
  padding: 0;
  background-color: #fff;
  border: 1px solid #e3e3e3;
  border-radius: 4px;
  box-shadow: rgb(0 0 0 / 30%) 0px 1px 4px -1px;
}

.mapml-feature-index-button button.mapml-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  /* Cancel ol.css's .ol-control button margin (1px), which otherwise makes
     the container 2px wider than the 40px layer-control pill. */
  margin: 0;
  padding: 0;
  color: #333;
  background-color: #fff;
  border: none;
  border-radius: 4px;
  cursor: pointer;
}

.mapml-feature-index-button button.mapml-button:disabled {
  cursor: default;
  opacity: 0.6;
}

/* OL's ol.css puts a 1px solid subtle-gray outline on .ol-control button for
   both :hover and :focus. Drop it and draw the shared focus ring so every
   control shows the same indicator (see --mapml-focus-ring-color on :host). */
.mapml-feature-index-button > button:hover,
.mapml-feature-index-button > button:focus:not(:focus-visible) {
  outline: none;
}
.mapml-feature-index-button > button:focus-visible {
  outline: 2px solid var(--mapml-focus-ring-color);
  outline-offset: 1px;
}

.mapml-feature-index-button .mapml-feature-index-button-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  /* Real icon comes from background-image; hide any residual text node. */
  font-size: 0;
  background-position: center;
  background-repeat: no-repeat;
  background-size: 24px 24px;
  background-image: ${CAMPAIGN_SVG_URL};
}
`;
