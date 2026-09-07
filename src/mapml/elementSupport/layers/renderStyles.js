/**
 * Insert a `<map-style>`/`<map-link rel=stylesheet>`-generated `<style>`/`<link>`
 * element into a layer's shadow-DOM container, preserving light-DOM order among
 * the rendered style siblings so the CSS cascade matches author order.
 *
 * Ported from MapML.js `src/mapml/elementSupport/layers/renderStyles.js`. Bound
 * to a layer whose `this._container` is the DOM element that holds the rendered
 * styles and (in this OpenLayers port) the hidden per-feature style probes; the
 * probe `<svg>` plays the role MapML.js's rendered feature/vector container
 * plays, so styles are inserted before it.
 */
export function renderStyles(mapStyleOrLink) {
  const e = mapStyleOrLink.link || mapStyleOrLink.styleElement;
  if (e === undefined) return;

  const getStylePositionAndNode = (styleOrLink) => {
    const renderedSiblingStyles = Array.from(
      this._container.querySelectorAll('style, link[rel="stylesheet"]')
    );

    if (renderedSiblingStyles.length === 0) {
      const lastChild = this._container.lastChild;
      if (!lastChild) {
        return { position: 'afterbegin', node: this._container };
      }
      const isSVG = lastChild.nodeName === 'svg' || lastChild.nodeName === 'SVG';
      const isContainer =
        lastChild.classList?.contains('mapml-style-probe') ||
        lastChild.classList?.contains('mapml-vector-container');
      return isSVG || isContainer
        ? { position: 'beforebegin', node: lastChild }
        : { position: 'afterend', node: lastChild };
    }

    const mapStyleOrLinkLightDOMElement =
      styleOrLink.mapStyle || styleOrLink.mapLink;

    for (let i = 0; i < renderedSiblingStyles.length; i++) {
      const rendered = renderedSiblingStyles[i];
      const siblingMapStyleOrLinkLightDOMElement =
        rendered.mapStyle || rendered.mapLink;
      if (
        siblingMapStyleOrLinkLightDOMElement &&
        mapStyleOrLinkLightDOMElement.compareDocumentPosition(
          siblingMapStyleOrLinkLightDOMElement
        ) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ) {
        return { position: 'beforebegin', node: rendered };
      }
    }
    return { position: 'afterend', node: renderedSiblingStyles.at(-1) };
  };

  const positionAndNode = getStylePositionAndNode(e);
  positionAndNode.node.insertAdjacentElement(positionAndNode.position, e);
}
