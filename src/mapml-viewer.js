/**
 * `<mapml-viewer>` — root MapML map container.
 *
 * Phase 0 scaffold: registers the custom element and renders an empty
 * shadow-root container. The OpenLayers `Map`/`View` are wired in Phase 1.
 */
export class HTMLMapmlViewerElement extends HTMLElement {
  static get observedAttributes() {
    return ['lat', 'lon', 'zoom', 'projection', 'controls'];
  }

  connectedCallback() {
    if (this._container) {
      return;
    }
    const shadow = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = [
      ':host { display: inline-block; contain: content; }',
      '.mapml-container { position: relative; width: 100%; height: 100%; }'
    ].join('\n');
    const container = document.createElement('div');
    container.className = 'mapml-container';
    shadow.append(style, container);
    this._container = container;
  }
}

if (!customElements.get('mapml-viewer')) {
  customElements.define('mapml-viewer', HTMLMapmlViewerElement);
}
