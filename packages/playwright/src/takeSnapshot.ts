import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { type DOMSnapshots, type SerializedIframeNode, logger } from "@chromatic-com/shared-e2e";
import type { Frame, Page, TestInfo } from "@playwright/test";
import { NodeType, type serializedNodeWithId } from "@rrweb/types";

import type { takeSnapshot as browserTakeSnapshot } from "./browser";

const browserEntry = createRequire(import.meta.url).resolve("@chromatic-com/playwright/browser");
const browserScript = readFileSync(browserEntry, "utf-8");

type TestID = TestInfo["testId"];
type SnapshotName = keyof DOMSnapshots;
export const chromaticSnapshots: Map<
  TestID,
  Map<SnapshotName, DOMSnapshots[SnapshotName]>
> = new Map();

async function takeSnapshot(page: Page, testInfo: TestInfo): Promise<void>;
async function takeSnapshot(page: Page, name: string, testInfo: TestInfo): Promise<void>;
async function takeSnapshot(
  page: Page,
  nameOrTestInfo: string | TestInfo,
  maybeTestInfo?: TestInfo,
): Promise<void> {
  let name: string;
  let testId: string;
  if (typeof nameOrTestInfo === "string") {
    if (!maybeTestInfo) throw new Error("Incorrect usage");
    testId = maybeTestInfo.testId;
    name = nameOrTestInfo;
  } else {
    testId = nameOrTestInfo.testId;
    const number = (chromaticSnapshots.get(testId)?.size ?? 0) + 1;
    name = `Snapshot #${number}`;
  }

  page.on("console", (msg) => {
    logger.log(`CONSOLE: "${msg.text()}"`);
  });

  // Serialize and capture the DOM
  const { domSnapshot, pseudoClassIds, colorScheme } = await executeSnapshotScript(page);

  // First iframe is the main document, skip it.
  // This returns all iframes, even the nested ones.
  const iframes = page.frames().slice(1);

  if (iframes.length > 0) {
    const iframeNodes: SerializedIframeNode[] = findIframes(domSnapshot);
    const usedIndexes = new Set<number>();

    for (const [index, iframe] of iframes.entries()) {
      const node =
        // Prefer iframe with matching URL
        filterIframes(iframeNodes, iframe.url(), usedIndexes) ||
        // Fallback to pick the iframe based on order
        iframeNodes[index];

      if (!node) {
        continue;
      }

      usedIndexes.add(iframeNodes.indexOf(node));

      const iframeSnapshot = await executeSnapshotScript(iframe);
      node.contentDocument = iframeSnapshot.domSnapshot;
      node.pseudoClassIds = iframeSnapshot.pseudoClassIds;

      // Detect nested iframes
      iframeNodes.push(...findIframes(iframeSnapshot.domSnapshot));
    }
  }

  const bufferedSnapshot = Buffer.from(JSON.stringify(domSnapshot));
  let testSnapshots = chromaticSnapshots.get(testId);
  if (!testSnapshots) {
    // map used so the snapshots are always in order
    testSnapshots = new Map();
    chromaticSnapshots.set(testId, testSnapshots);
  }
  testSnapshots.set(name, {
    snapshot: bufferedSnapshot,
    viewport: page.viewportSize() || { width: 1280, height: 720 },
    colorScheme,
    pseudoClassIds,
  });
}

async function executeSnapshotScript(context: Page | Frame) {
  const snapshot = await context.evaluate<string>(
    // Wrapper is needed to scope all inlined definitions of browser script, as
    // it contains bundled rrweb-snapshot that inlines variables like "const node = ...".
    `async function wrapper() {
      ${browserScript}

      return JSON.stringify(await takeSnapshot());
    }()`,
  );

  // Additional JSON.stringify + parse needed for deeply nested DOMs: https://github.com/chromaui/chromatic-e2e/issues/307
  return JSON.parse(snapshot) as ReturnType<typeof browserTakeSnapshot>;
}

function findIframes(
  node: serializedNodeWithId,
): (serializedNodeWithId & { type: NodeType.Element; tagName: "iframe" })[] {
  if (node.type === NodeType.Element && node.tagName === "iframe") {
    return [node as serializedNodeWithId & { type: NodeType.Element; tagName: "iframe" }];
  }

  if ("childNodes" in node) {
    return node.childNodes.flatMap((childNode) => {
      return findIframes(childNode);
    });
  }

  return [];
}

function filterIframes(
  nodes: SerializedIframeNode[],
  url: string,
  usedIndexes: Set<number>,
): SerializedIframeNode | undefined {
  return nodes.find((node, index) => {
    if (usedIndexes.has(index)) {
      return false;
    }

    // rrweb-snapshot rewrites "src" -> "rr_src": https://github.com/rrweb-io/rrweb/blob/801c984d205bfab0f162d775b38033bd09c86b7a/packages/rrweb-snapshot/src/snapshot.ts#L768-L776
    return node.attributes?.rr_src === url;
  });
}

export { takeSnapshot };
