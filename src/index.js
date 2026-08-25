import { HTMLMapmlViewerElement } from './mapml-viewer.js';
import { HTMLLayerElement } from './map-layer.js';
import { HTMLExtentElement } from './map-extent.js';
import { HTMLInputElement } from './map-input.js';
import { HTMLLinkElement } from './map-link.js';
import { HTMLMapCaptionElement } from './map-caption.js';

if (!customElements.get('map-layer')) {
  customElements.define('map-layer', HTMLLayerElement);
}
if (!customElements.get('map-extent')) {
  customElements.define('map-extent', HTMLExtentElement);
}
if (!customElements.get('map-input')) {
  customElements.define('map-input', HTMLInputElement);
}
if (!customElements.get('map-link')) {
  customElements.define('map-link', HTMLLinkElement);
}
if (!customElements.get('map-caption')) {
  customElements.define('map-caption', HTMLMapCaptionElement);
}

export {
  HTMLMapmlViewerElement,
  HTMLLayerElement,
  HTMLExtentElement,
  HTMLInputElement,
  HTMLLinkElement,
  HTMLMapCaptionElement
};
