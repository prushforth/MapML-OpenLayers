/**
 * Calculate the sequence position for map elements based on their position in a
 * sequence of target elements (map-tile, map-feature, map-extent).
 * - map-extent: Each element gets its own unique position (each is its own MapExtentLayer)
 * - map-tile/map-feature: Adjacent elements of same type share the same position (they share a MapTileLayer/MapFeatureLayer)
 * - used to set the zIndex for the LayerGroup's _container (rendering).
 *
 * @param {HTMLElement} element - The element to calculate position for (map-tile, map-extent, or map-feature)
 * @returns {number} The position of this element's LayerGroup
 */
export function calculatePosition(element) {
  const tagName = element.tagName.toLowerCase();
  const validTags = ['map-tile', 'map-extent', 'map-feature'];

  // Validate element type
  if (!validTags.includes(tagName)) {
    console.warn(`calculatePosition: Invalid element type ${tagName}`);
    return 0;
  }

  // Get parent - could be Element or ShadowRoot
  const parent = element.parentNode;
  if (!parent) return 1;

  // Get children - works for both Element and ShadowRoot
  // For ShadowRoot, we need to filter to get only element nodes
  const children =
    parent.children ||
    Array.from(parent.childNodes).filter(
      (node) => node.nodeType === Node.ELEMENT_NODE
    );

  if (!children || children.length === 0) return 1;

  let position = 0;
  let lastTag = null;
  let foundTarget = false;

  // Iterate through all child elements
  for (const child of children) {
    // Skip non-element nodes (shouldn't happen with .children, but safe for childNodes)
    if (child.nodeType !== Node.ELEMENT_NODE) continue;

    const childTag = child.tagName.toLowerCase();

    // Skip non-map elements
    if (!validTags.includes(childTag)) continue;

    // Check if we've reached our target element
    if (child === element) {
      foundTarget = true;

      // map-extent always needs a new z-index
      if (childTag === 'map-extent') {
        position++;
        return position;
      }

      // For map-tile and map-feature:
      // If this element continues a sequence of the same type, return the current z-index
      if (lastTag === childTag) {
        return position;
      }

      // This element starts a new layer group
      position++;
      return position;
    }

    // Before reaching target, count layer group transitions
    if (!foundTarget) {
      if (childTag === 'map-extent') {
        // Each map-extent increments z-index
        position++;
      } else if (lastTag !== null && lastTag !== childTag) {
        // Transition between different types (excluding map-extent)
        position++;
      } else if (lastTag === null) {
        // First valid element starts at z-index 1
        position = 1;
      }

      lastTag = childTag;
    }
  }
  // Element not found (shouldn't happen in normal usage)
  return 0;
}

// MapML content layers carry NO explicit zIndex, so an ol/layer/Group renders
// its children in collection order (OL fills undefined leaf zIndex with the
// group's, all landing at 0, then a stable sort preserves collection order).
// To keep render order == document order, sublayers must be held in the
// collection in DOM order. These helpers do that WITHOUT storing a fixed
// numeric position: each member carries a `_getPos()` closure that recomputes
// its owner element's DOM position on demand, so a later DOM reorder (which
// shifts siblings' positions) re-sorts correctly.

// Insert `layer` into `collection` at the slot dictated by its live DOM
// position (`getPos`), before the first existing member with a greater
// position. Painter's model: lower position (earlier in document) renders
// first / underneath.
export function insertByPosition(collection, layer, getPos) {
  layer._getPos = getPos;
  const pos = getPos();
  const arr = collection.getArray();
  let insertAt = arr.length;
  for (let i = 0; i < arr.length; i++) {
    const other = arr[i]._getPos;
    if (other && other() > pos) {
      insertAt = i;
      break;
    }
  }
  collection.insertAt(insertAt, layer);
}

// Re-sort `collection` so its members follow their live DOM positions again,
// after a drag-reorder relocated the owning elements (their `_getPos` closures
// now report new positions). No-op when already ordered.
export function resortByPosition(collection) {
  const current = collection.getArray();
  const sorted = current
    .slice()
    .sort((a, b) => (a._getPos ? a._getPos() : 0) - (b._getPos ? b._getPos() : 0));
  const changed = sorted.some((l, i) => l !== current[i]);
  if (!changed) return;
  for (const l of sorted) collection.remove(l);
  for (const l of sorted) collection.push(l);
}
