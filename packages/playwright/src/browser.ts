import { type DOMSnapshots } from "@chromatic-com/shared-e2e";
import { enhanceNode } from "@chromatic-com/shared-e2e/utils/rrweb-snapshot";
import { type serializedNodeWithId } from "@rrweb/types";
import { snapshot, createMirror } from "rrweb-snapshot";

export type { takeSnapshot };

async function takeSnapshot() {
  const mirror = createMirror();
  const domSnapshot = snapshot(document, {
    recordCanvas: true,
    mirror,
    onSerialize: (node) => enhanceNode(node, mirror),
  })!;

  const colorScheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";

  const pseudoClassIds: DOMSnapshots[string]["pseudoClassIds"] = {};

  for (const className of [":hover", ":focus", ":focus-visible", ":active"] as const) {
    const elements = document.querySelectorAll(className);
    const ids = Array.from(elements, (el) => mirror.getId(el)).filter((id) => id !== -1);
    pseudoClassIds[className] = ids;
  }

  await replaceBlobUrls(domSnapshot);

  return { domSnapshot, pseudoClassIds, colorScheme } as const;
}

async function replaceBlobUrls(node: serializedNodeWithId) {
  if (!("childNodes" in node)) {
    return;
  }

  await Promise.all(
    node.childNodes.map(async (childNode) => {
      if (
        "tagName" in childNode &&
        childNode.tagName === "img" &&
        typeof childNode.attributes.src === "string" &&
        childNode.attributes.src?.startsWith("blob:")
      ) {
        const base64Url = await toDataURL(childNode.attributes.src);
        childNode.attributes.src = base64Url;
      }

      if ("childNodes" in childNode && childNode.childNodes?.length) {
        await replaceBlobUrls(childNode);
      }
    }),
  );
}

async function toDataURL(url: string): Promise<string> {
  const blob = await fetch(url).then((res) => res.blob());

  return new Promise<string>((resolveFileRead, reject) => {
    const reader = new FileReader();
    // oxlint-disable-next-line typescript/no-base-to-string
    reader.onloadend = () => resolveFileRead(reader.result?.toString() || "");
    reader.onerror = reject;

    // convert the blob to base64 string
    reader.readAsDataURL(blob);
  });
}

// This is never used, but needed to mark takeSnapshot as used to avoid tree-shaking dropping it
(window as any).__chromatic_takeSnapshot = takeSnapshot;
