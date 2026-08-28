/**
 * Stylesheet for {@link FeatureInteraction}'s hover tooltip and click popup,
 * injected into the viewer's shadow root next to the other control styles.
 * The popup content wrapper keeps MapML.js's `.mapml-popup-content` class so
 * authored property markup styles the same across the sibling ports.
 */
export const featureInteractionCss = `
.mapml-feature-tooltip {
  padding: 2px 8px;
  background: #fff;
  border: 1px solid #b0b0b0;
  border-radius: 3px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
  font: 12px/1.4 system-ui, sans-serif;
  color: #222;
  white-space: nowrap;
  pointer-events: none;
}

.mapml-popup {
  position: relative;
  min-width: 165px;
  max-width: 280px;
  padding: 10px 14px 8px;
  background: #fff;
  border-radius: 6px;
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.4);
}

.mapml-popup-content {
  max-height: 200px;
  overflow: auto;
  font: 13px/1.4 system-ui, sans-serif;
  color: #222;
}

.mapml-popup-content table {
  border-collapse: collapse;
}

.mapml-popup-close-button {
  position: absolute;
  top: 2px;
  right: 4px;
  padding: 0 4px;
  border: none;
  background: transparent;
  font-size: 18px;
  line-height: 1;
  color: #6b6b6b;
  cursor: pointer;
}

.mapml-popup-close-button:hover {
  color: #222;
}

.mapml-zoom-link {
  display: inline-block;
  margin-top: 8px;
  font: 13px/1.4 system-ui, sans-serif;
  color: #1a73e8;
}
`;
