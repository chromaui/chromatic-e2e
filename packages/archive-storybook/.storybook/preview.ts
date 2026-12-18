import { type SavedSnapshot } from "@chromatic-com/shared-e2e";
import {
  isElement,
  isIframeElement,
  isIframeSerializedNode,
} from "@chromatic-com/shared-e2e/utils/nodes";
import { adoptStylesheets } from "@chromatic-com/shared-e2e/utils/rrweb-snapshot";
import type { serializedNodeWithId } from "@rrweb/types";
import { NodeType } from "@rrweb/types";
import { rebuild, createMirror, createCache, type Mirror } from "rrweb-snapshot";
import type { RenderContext, RenderToCanvas, WebRenderer } from "storybook/internal/types";

import { addPseudoClassSelectors } from "../src/pseudo-class-selectors.ts";

const pageUrl = new URL(window.location.href);
pageUrl.pathname = "";
pageUrl.search = "";
const strippedUrl = pageUrl.toString().replace(/\/$/, "");

export interface RRWebFramework extends WebRenderer {
  component: undefined;
  storyResult: Record<string, never>;
}

const findHtmlNode = (node: serializedNodeWithId): serializedNodeWithId | undefined => {
  if (node.type === NodeType.Element && node.tagName === "html") {
    return node;
  }

  if ("childNodes" in node) {
    return node.childNodes.find((childNode) => {
      return findHtmlNode(childNode);
    });
  }

  return undefined;
};

const findNodeById = (node: serializedNodeWithId, id: number): serializedNodeWithId | undefined => {
  if (node.id === id) {
    return node;
  }

  if ("childNodes" in node) {
    for (const childNode of node.childNodes) {
      const match = findNodeById(childNode, id);

      if (match) {
        return match;
      }
    }
  }

  return undefined;
};

// NOTE: This is duplicated in the shared package due to bundling issues
function snapshotFileName(snapshotId: string, viewport: string) {
  const fileNameParts = [snapshotId, viewport, "snapshot.json"];
  return fileNameParts.join(".");
}

async function fetchSnapshot(context: RenderContext<RRWebFramework>): Promise<SavedSnapshot> {
  const { url, id } = context.storyContext.parameters.server;
  const { viewport } = context.storyContext.globals;

  // Viewport seems to be a string or an object
  let viewportName;
  if (typeof viewport === "string") {
    viewportName = viewport;
  } else if (viewport?.value !== undefined) {
    // Viewport addon's toolbar selection `{ value, isRotated }`
    viewportName = viewport.value;
  } else if (viewport?.width !== undefined) {
    // NOTE: This is duplicated in the shared package due to bundling issues
    viewportName = `w${viewport.width}h${viewport.height}`;
  }

  let response = viewportName
    ? await fetch(`${url}/${snapshotFileName(id, viewportName)}`)
    : undefined;

  if (!response?.ok) {
    // Possibly a viewport was specified that we haven't captured, or none is selected,
    // so we'll load the default viewport snapshot instead.
    const { defaultViewport } = context.storyContext.parameters.viewport;
    response = await fetch(`${url}/${snapshotFileName(id, defaultViewport)}`);
  }

  return response.json();
}

const renderToCanvas: RenderToCanvas<RRWebFramework> = async (context) => {
  const { snapshot, pseudoClassIds } = await fetchSnapshot(context);

  // The snapshot is a representation of a complete HTML document
  const htmlNode = findHtmlNode(snapshot);

  // If you rebuild the full snapshot with rrweb (the document) it will replace the
  // current document and call `document.open()` in the process, which unbinds all event handlers
  // (and breaks Storybook).
  // However, if you just rebuild the html element part, it will recreate but not attempt to
  // insert it in the DOM.
  const mirror = createMirror();
  const html = rebuild(htmlNode!, {
    doc: document,
    mirror,
    cache: createCache(),
    afterAppend: createAfterAppend(snapshot, mirror),

    // Rebuilding into Storybook's own document, instead of a sandboxed iframe, is intended.
    // rrweb-snapshot rebuilds the <script> elements of the snapshot as <noscript>.
    UNSAFE_allowUnprotectedRebuild: true,
  }) as HTMLElement;

  for (const [className, ids] of Object.entries(pseudoClassIds)) {
    for (const id of ids) {
      const el = mirror.getNode(id);

      if (isElement(el)) {
        el.classList.add(className);
      }
    }
  }

  // Now we insert the rebuilt html element in the DOM
  document.replaceChild(html, document.children[0]);

  // Storybook's WebView will throw an error if it cannot find these two ids in the DOM.
  // We never render docs (so the #storybook-docs doesn't matter), and our`renderToCanvas`
  // function is already ignoring the #storybook-root (`element` above), so it doesn't matter where
  // they are or what they contain.
  // We make them a script in the head to ensure they don't impact layout.
  document.head.innerHTML +=
    '<script id="storybook-root"></script><script id="storybook-docs"></script>';

  // Makes the pseudo-state classes added above apply styles. Must be done after the `innerHTML`
  // assignment above, as it re-creates the stylesheets of <head>.
  addPseudoClassSelectors(document);

  // Fonts can change the size of the scrollable content
  await document.fonts.ready;
  await restoreScrollPositions(document, mirror);

  context.showMain();
  return () => {}; // We can't really cleanup
};

/**
 * Restores the captured scroll positions of nested scroll containers.
 *
 * `rebuild()` sets them while the rebuilt `<html>` is not yet in the document. Elements without
 * layout cannot scroll, so the positions are reset to zero. Set them again once the rebuilt
 * document is attached and styled, and the images inside the scroll container have loaded.
 *
 * The scroll position of the page itself, captured on `<html>` and `<body>`, is not restored.
 * See https://github.com/chromaui/chromatic-e2e/issues/453
 */
async function restoreScrollPositions(doc: Document, mirror: Mirror) {
  const restores = mirror.getIds().map(async (id) => {
    const node = mirror.getNode(id);

    if (!isElement(node) || node === doc.documentElement || node === doc.body) {
      return;
    }

    const meta = mirror.getMeta(node);

    if (meta?.type !== NodeType.Element) {
      return;
    }

    const { rr_scrollLeft, rr_scrollTop } = meta.attributes;

    if (typeof rr_scrollLeft !== "number" && typeof rr_scrollTop !== "number") {
      return;
    }

    // Images without explicit dimensions change the size of the scrollable content once loaded
    await waitForImages(node);

    if (typeof rr_scrollLeft === "number") {
      node.scrollLeft = rr_scrollLeft;
    }

    if (typeof rr_scrollTop === "number") {
      node.scrollTop = rr_scrollTop;
    }
  });

  await Promise.all(restores);
}

function waitForImages(element: Element) {
  const pending = Array.from(element.querySelectorAll("img")).filter(
    // Lazy images outside of the scrolled area would not load until they are scrolled into view
    (img) => !img.complete && img.loading !== "lazy",
  );

  return Promise.all(
    pending.map(
      (img) =>
        new Promise((resolve) => {
          img.addEventListener("load", resolve, { once: true });
          img.addEventListener("error", resolve, { once: true });
        }),
    ),
  );
}

function createAfterAppend(snapshot: serializedNodeWithId, mirror: Mirror) {
  return function afterAppend(node: Node, id: number) {
    if (isElement(node) && node.shadowRoot) {
      adoptStylesheets(node, mirror.getMeta(node));
    }

    if (!isIframeElement(node)) {
      return;
    }

    const serializedNode = findNodeById(snapshot, id);

    if (!serializedNode || !isIframeSerializedNode(serializedNode)) {
      return;
    }

    // `isIframeSerializedNode` checks that `contentDocument` is present
    const contentDocument = serializedNode.contentDocument!;

    node.onload = () => {
      const doc = node.contentDocument;

      if (!doc) {
        return;
      }

      const mirror = createMirror();

      rebuild(contentDocument, {
        doc,
        mirror,
        cache: createCache(),

        // Recursively build iframes within iframes
        afterAppend: createAfterAppend(contentDocument, mirror),
        UNSAFE_allowUnprotectedRebuild: true,
      });

      addPseudoClassSelectors(doc);

      for (const [className, ids] of Object.entries(serializedNode.pseudoClassIds ?? {})) {
        for (const id of ids) {
          const el = mirror.getNode(id);

          if (isElement(el)) {
            el.classList.add(className);
          }
        }
      }
    };
  };
}

export default {
  renderToCanvas,
  parameters: {
    server: { url: strippedUrl },
    layout: "fullscreen",
  },
};
