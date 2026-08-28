/**
 * `<map-properties>` — holds a feature's metadata (a property table or freeform
 * HTML), rendered into the feature popup. Ported from MapML.js
 * `src/map-properties.js`; popup rendering lands with feature interactivity.
 */
export class HTMLPropertiesElement extends HTMLElement {
  static get observedAttributes() {
    return [];
  }

  attributeChangedCallback() {}
  constructor() {
    super();
  }
  connectedCallback() {}
  disconnectedCallback() {}
}
