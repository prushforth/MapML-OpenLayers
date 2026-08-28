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

/* --- Popup skip-button navigation bar (ported from MapML.js MapLayer.js) --- */
.mapml-popup-divider {
  margin: 8px 0 6px;
  border: none;
  border-top: 1px solid #ddd;
}

.mapml-focus-buttons {
  display: flex;
  align-items: center;
  gap: 4px;
}

.mapml-popup-button {
  padding: 0 6px;
  border: 1px solid #ccc;
  border-radius: 3px;
  background: #fff;
  font-size: 13px;
  line-height: 1.6;
  color: #222;
  cursor: pointer;
}

.mapml-popup-button:hover {
  background: #f0f0f0;
}

.mapml-feature-count {
  margin: 0 4px;
  font: 12px/1.4 system-ui, sans-serif;
  color: #444;
}

/* --- Focusable proxies over canvas-rendered features (a11y) --- */
.mapml-feature-focus-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}

.mapml-feature-focus-layer .mapml-feature-focus-proxy {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: 0;
  border: 0;
  background: transparent;
  color: transparent;
  overflow: hidden;
  transform: translate(-50%, -50%);
  outline: none;
}

.mapml-feature-focus-ring {
  position: absolute;
  box-sizing: border-box;
  border: 2px solid #1a73e8;
  border-radius: 3px;
  outline: 2px solid rgba(255, 255, 255, 0.85);
  box-shadow: 0 0 0 4px rgba(26, 115, 232, 0.25);
  pointer-events: none;
}
`;
