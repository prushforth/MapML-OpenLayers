/**
 * `<map-input>` — declarative variable referenced by a sibling `<map-link>`'s
 * `tref`. Metadata only; it renders nothing. Named `HTMLInputElement` to match
 * MapML.js (module-scoped, deliberately shadowing the built-in interface).
 *
 * Phase 1 reads only the subset needed for OSMTILE raster tile templates:
 * `type="zoom"` and `type="location" axis="column|row" units="tilematrix"`.
 */
export class HTMLInputElement extends HTMLElement {
  static get observedAttributes() {
    return ['name', 'type', 'axis', 'units', 'min', 'max', 'value'];
  }

  get name() {
    return this.getAttribute('name') || '';
  }
  get type() {
    return this.getAttribute('type') || '';
  }
  get axis() {
    return this.getAttribute('axis') || '';
  }
  get units() {
    return this.getAttribute('units') || '';
  }
}
