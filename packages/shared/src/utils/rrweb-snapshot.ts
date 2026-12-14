import { NodeType, type serializedNodeWithId } from "@rrweb/types";
import { absolutifyURLs, markCssSplits, stringifyStylesheet, type Mirror } from "rrweb-snapshot";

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
  restoreVarShorthands(node, serializedNode);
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

/**
 * A `var()` shorthand followed by one of its own longhands, e.g. `background: var(--c); background-size: 200%`,
 * is serialized by `.cssText` as empty longhands (`background-image: ; ...`), losing the value.
 * The source text still has it, so use that as long as nothing (e.g. `insertRule`) has changed the
 * stylesheet since it was parsed.
 *
 * Known limitation: a CSSOM edit that changes only the `var()` of such a shorthand, e.g. from
 * `var(--a)` to `var(--b)`, is not detected, and the stale source text is used. The edited rule
 * serializes to the same empty longhands, and the CSSOM does not expose the `var()` anywhere else.
 *
 * See rrweb-io/rrweb#1322, #1667, #2052
 */
function restoreVarShorthands(node: Node, serializedNode: serializedNodeWithId) {
  if (serializedNode.type !== NodeType.Element || serializedNode.tagName !== "style") {
    return;
  }

  const cssText = serializedNode.attributes._cssText;
  const style = node as HTMLStyleElement;
  const view = style.ownerDocument.defaultView;

  if (typeof cssText !== "string" || !cssText.includes(": ;")) {
    return;
  }

  if (!style.sheet || !style.textContent || !view) {
    return;
  }

  try {
    const parsed = new view.CSSStyleSheet();
    parsed.replaceSync(style.textContent);

    // `replaceSync()` drops `@import` rules, so a <style> with them is skipped here too. That is
    // intended: rrweb-snapshot inlines the imported stylesheets into `_cssText`, and the source
    // text would replace them with a bare `@import url(...)`.
    if (stringifyRules(parsed) !== stringifyRules(style.sheet)) {
      return;
    }
  } catch {
    // Constructable stylesheets are not supported
    return;
  }

  let restored = absolutifyURLs(style.textContent, getDocumentHref(style.ownerDocument));

  if (style.childNodes.length > 1) {
    restored = markCssSplits(restored, style);
  }

  serializedNode.attributes._cssText = restored;
}

function stringifyRules(stylesheet: CSSStyleSheet) {
  return Array.from(stylesheet.cssRules, (rule) => rule.cssText).join("");
}

/** Same base URL as rrweb-snapshot uses for `absolutifyURLs()` */
function getDocumentHref(doc: Document) {
  const anchor = doc.createElement("a");
  anchor.setAttribute("href", "");
  return anchor.href;
}
