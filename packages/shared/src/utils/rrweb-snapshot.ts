import type { serializedNodeWithId } from "@rrweb/types";
import { stringifyStylesheet, type Mirror } from "rrweb-snapshot";

import { isElement } from "./nodes";

/**
 * Serialized shadow host with the constructed stylesheets of its shadow root.
 *
 * The field name must stay stable: archives captured with the former `@chromaui/rrweb-snapshot`
 * fork contain it, and they must still render in newer archive Storybooks.
 */
export type SerializedShadowHost = serializedNodeWithId & {
  chromaticAdoptedStylesheets?: string[];
};

/**
 * Adds the information that rrweb-snapshot does not capture to the serialized `node`.
 * Call this from `snapshot()`'s `onSerialize`, with the same `mirror` as passed to `snapshot()`:
 *
 * ```ts
 * snapshot(document, { mirror, onSerialize: (node) => enhanceNode(node, mirror) });
 * ```
 */
export function enhanceNode(node: Node, mirror: Mirror) {
  // rrweb-snapshot adds the node to the mirror before calling `onSerialize`, and the
  // serialized node in the mirror is the same object that ends up in the snapshot
  const serializedNode = mirror.getMeta(node);

  if (!serializedNode) {
    return;
  }

  captureAdoptedStylesheets(node, serializedNode);
}

/**
 * Re-adopts constructed stylesheets captured by {@link enhanceNode}.
 * Call this from `rebuild()`'s `afterAppend`, once the shadow root is attached.
 */
export function adoptStylesheets(node: Node, serializedNode: SerializedShadowHost | null) {
  const stylesheets = serializedNode?.chromaticAdoptedStylesheets;
  const shadowRoot = isElement(node) ? node.shadowRoot : null;
  const view = node.ownerDocument?.defaultView;

  if (!stylesheets?.length || !shadowRoot || !view) {
    return;
  }

  const adopted = stylesheets.map((cssText) => {
    // Stylesheet must be constructed by the same document that adopts it
    const stylesheet = new view.CSSStyleSheet();
    stylesheet.replaceSync(cssText);
    return stylesheet;
  });

  shadowRoot.adoptedStyleSheets = [...shadowRoot.adoptedStyleSheets, ...adopted];
}

/**
 * rrweb-snapshot ignores `adoptedStyleSheets`, e.g. ones that Lit components use for their styles.
 */
function captureAdoptedStylesheets(node: Node, serializedNode: SerializedShadowHost) {
  // Check the DOM instead of `serializedNode.isShadowHost`: rrweb-snapshot sets it only after `onSerialize`
  const adoptedStyleSheets = isElement(node) ? node.shadowRoot?.adoptedStyleSheets : undefined;

  if (!adoptedStyleSheets?.length) {
    return;
  }

  serializedNode.chromaticAdoptedStylesheets = Array.from(adoptedStyleSheets, (stylesheet) =>
    stringifyStylesheet(stylesheet),
  ).filter((cssText) => cssText != null);
}
