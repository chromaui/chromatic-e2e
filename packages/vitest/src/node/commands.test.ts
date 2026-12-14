import * as shared from "@chromatic-com/shared-e2e";
import { expect, test, vi } from "vitest";
import type { BrowserCommandContext } from "vitest/node";

import { runFixture } from "../../test/utils/node";
import type { ResolvedOptions } from "../types";
import { createCommands } from "./commands";
import { trackEvent } from "./telemetry";

vi.mock("@chromatic-com/shared-e2e/write-archive/index");
vi.mocked(shared.writeTestResult).mockImplementation(() =>
  Promise.resolve({ storiesFile: "test.stories.json" }),
);

// Prevent trackEvent from sending real events while keeping call records
vi.mock("./telemetry", { spy: true });
vi.mocked(trackEvent).mockImplementation(() => {});

test("writes test results with full test name", async () => {
  /** See {@link file://./../../test/fixtures/test-names.test.ts} */
  await runFixture({ include: ["test-names.test.ts"] });

  const tests = vi
    .mocked(shared.writeTestResult)
    .mock.calls.map((call) => [...call[0].titlePath, ...Object.keys(call[1])]);

  expect(tests).toMatchInlineSnapshot(`
    [
      [
        "test-names",
        "test #1 / Snapshot #1",
      ],
      [
        "test-names",
        "suite #2 / test #2 / Snapshot #1",
      ],
      [
        "test-names",
        "suite #3 / nested suite #3 / test #3 / Snapshot #1",
      ],
      [
        "test-names",
        "duplicate test name / Snapshot #1",
      ],
      [
        "test-names",
        "duplicate test name / Snapshot #1 (2)",
      ],
      [
        "test-names",
        "duplicate test name / Snapshot #1 (3)",
      ],
      [
        "test-names",
        "duplicate test name with special character @ / Snapshot #1",
      ],
      [
        "test-names",
        "duplicate test name with special character * / Snapshot #1 (2)",
      ],
      [
        "test-names",
        "duplicate test name with special character # / Snapshot #1 (3)",
      ],
      [
        "test-names",
        "duplicate snapshot names / example",
      ],
    ]
  `);
});

test("writes test title without extensions", async () => {
  /** See {@link file://./../../test/fixtures/nested/directories/expected-name.this-should-be-ignored.and-this.test.ts} */
  await runFixture({
    include: ["nested/directories/expected-name.this-should-be-ignored.and-this.test.ts"],
  });

  expect(shared.writeTestResult).toHaveBeenCalledTimes(1);

  const call = vi.mocked(shared.writeTestResult).mock.calls[0];
  const titlePath = call[0].titlePath;

  expect(titlePath).toMatchInlineSnapshot(`
    [
      "nested/directories/expected-name",
    ]
  `);
});

test("writes stable stories file IDs based on test's position in test module", async () => {
  /** See {@link file://./../../test/fixtures/test-names.test.ts} */
  await runFixture({ include: ["test-names.test.ts"] });
  const firstRun = vi
    .mocked(shared.writeTestResult)
    .mock.calls.map((call) => call[0].storiesFileId);

  vi.mocked(shared.writeTestResult).mockClear();

  await runFixture({ include: ["test-names.test.ts"] });
  const secondRun = vi
    .mocked(shared.writeTestResult)
    .mock.calls.map((call) => call[0].storiesFileId);

  expect(firstRun).toStrictEqual(secondRun);
  expect(firstRun).toMatchInlineSnapshot(`
    [
      "0",
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
    ]
  `);
});

test("writes stories file IDs with test file name when custom title is used", async () => {
  /** See {@link file://./../../test/fixtures/configure-calls.test.ts} */
  await runFixture({ include: ["configure-calls.test.ts"] });

  const calls = vi
    .mocked(shared.writeTestResult)
    .mock.calls.map((call) => [call[0].titlePath, call[0].storiesFileId]);

  expect(calls).toMatchInlineSnapshot(`
    [
      [
        [
          "Configure calls on different scopes",
        ],
        "configure-calls-0",
      ],
      [
        [
          "Configure calls on different scopes",
        ],
        "configure-calls-1",
      ],
    ]
  `);
});

test("writes test results with DOM snapshot", async () => {
  /** See {@link file://./../../test/fixtures/dom.test.ts} */
  await runFixture({ include: ["dom.test.ts"] });

  const snapshots = vi.mocked(shared.writeTestResult).mock.calls.map((call) => call[1]);

  expect(snapshots[0]).toHaveProperty("mount some elements / Snapshot #1");

  const { snapshot } = snapshots[0]["mount some elements / Snapshot #1"];
  const json = JSON.parse(Buffer.from(snapshot).toString());

  expect(json).toMatchInlineSnapshot(`
    [
      {
        "attributes": {},
        "childNodes": [
          {
            "id": "number",
            "textContent": "Heading",
            "type": 3,
          },
        ],
        "id": "number",
        "tagName": "h2",
        "type": 2,
      },
      {
        "attributes": {},
        "childNodes": [
          {
            "id": "number",
            "textContent": "Button",
            "type": 3,
          },
        ],
        "id": "number",
        "tagName": "button",
        "type": 2,
      },
    ]
  `);
});

test("writes test results with custom parameters", async () => {
  /** See {@link file://./../../test/fixtures/take-snapshot.test.ts} */
  await runFixture({ include: ["take-snapshot.test.ts"], provide: { testName: "five" } });

  const snapshots = vi.mocked(shared.writeTestResult).mock.calls.map((call) => call[1]);
  const parameters = snapshots
    .map((snapshot) => Object.values(snapshot).map((s) => s.parameters?.chromatic?.vitest))
    .flat();

  expect(parameters).toMatchInlineSnapshot(`
    [
      {
        "snapshot": "Named snapshot #1",
        "suites": [
          "suite #2",
          "suite #3",
          "suite #4",
        ],
        "test": "test #5",
      },
      {
        "snapshot": "Named snapshot #2",
        "suites": [
          "suite #2",
          "suite #3",
          "suite #4",
        ],
        "test": "test #5",
      },
      {
        "snapshot": "Snapshot #3",
        "suites": [
          "suite #2",
          "suite #3",
          "suite #4",
        ],
        "test": "test #5",
      },
      {
        "snapshot": "Snapshot #1",
        "suites": [
          "suite #2",
          "suite #3",
        ],
        "test": "test #6",
      },
      {
        "snapshot": "Snapshot #2",
        "suites": [
          "suite #2",
          "suite #3",
        ],
        "test": "test #6",
      },
    ]
  `);
});

test("writes archived assets even from first URL archiver sees", async () => {
  /** See {@link file://./../../test/fixtures/external-assets.test.ts} */
  await runFixture({ include: ["external-assets.test.ts"] });

  const assets = vi.mocked(shared.writeTestResult).mock.calls[0][2];
  const url = Object.keys(assets)[0];

  expect(url, "Expected to archive assets.external.css").toBeDefined();
  expect(url).toMatch(/assets\/external.css$/);

  expect(parseArchive(assets[url])).toMatchInlineSnapshot(`
    {
      "body": "body { background-color: red; }",
      "contentType": "text/css",
      "statusCode": 200,
      "statusText": "OK",
    }
  `);
});

test("writes archived assets even when browser cached them", { timeout: 30_000 }, async () => {
  await runFixture({
    include: [
      /** See {@link file://./../../test/fixtures/external-assets.test.ts} */
      "external-assets.test.ts",

      /** See {@link file://./../../test/fixtures/external-assets-caching-1.test.ts} */
      "external-assets-caching-1.test.ts",
      "external-assets-caching-2.test.ts",
      "external-assets-caching-3.test.ts",
      "external-assets-caching-4.test.ts",
      "external-assets-caching-5.test.ts",
    ],
    provide: { testName: "both" },

    // Run 2 browser contexts parallel, 3 test files in each.
    // This triggers complex caching case where 3 files share same cache, but the other 3 don't.
    maxWorkers: 2,
    fileParallelism: true,
  });

  const titles = vi
    .mocked(shared.writeTestResult)
    .mock.calls.map((call) => call[0].titlePath[0])
    .sort();

  // Expected files executed
  expect([...new Set(titles)]).toMatchInlineSnapshot(`
    [
      "external-assets",
      "external-assets-caching-1",
      "external-assets-caching-2",
      "external-assets-caching-3",
      "external-assets-caching-4",
      "external-assets-caching-5",
    ]
  `);

  // Each 6 files should take 2 snapshots
  expect(shared.writeTestResult).toHaveBeenCalledTimes(2 * 6);

  const assets = vi
    .mocked(shared.writeTestResult)
    .mock.calls.map((call) => call[2])
    .filter((assets) => Object.keys(assets).length > 0);

  expect(
    assets,
    `Expected to archive 12 assets, got ${formatResourceArchives(assets)}`,
  ).toHaveLength(2 * 6);

  for (const [index, asset] of assets.entries()) {
    const url = Object.keys(asset)[0];

    expect(url, `Expected to archive assets.external.css in test #${index + 1}`).toBeDefined();
    expect(url).toMatch(/assets\/external.css$/);

    expect(parseArchive(asset[url])).toMatchObject({
      contentType: "text/css",
      statusCode: 200,
      statusText: "OK",
      body: "body { background-color: red; }",
    });
  }
});

test("tracks command_failed when a command fails", async () => {
  const commands = createCommands({ telemetry: { enabled: true } } as ResolvedOptions);
  const context = createContext();

  await expect(commands.__chromatic_waitForIdleNetwork(context, 1)).rejects.toThrow(
    "No network idle tracker found for session session-1",
  );

  expect(trackEvent).toHaveBeenCalledWith(
    {
      eventType: "command_failed",
      level: "error",
      payload: {
        command: "__chromatic_waitForIdleNetwork",
        error: expect.objectContaining({
          message: "No network idle tracker found for session session-1",
        }),
      },
    },
    context.project.vitest,
    expect.anything(),
  );
});

test("identical failures are tracked only once", async () => {
  const commands = createCommands({ telemetry: { enabled: true } } as ResolvedOptions);
  const context = createContext();

  await expect(commands.__chromatic_waitForIdleNetwork(context, 1)).rejects.toThrow();
  await expect(commands.__chromatic_waitForIdleNetwork(context, 1)).rejects.toThrow();

  expect(getCommandFailedEvents()).toHaveLength(1);
});

test("identical failures are tracked again after reset", async () => {
  const commands = createCommands({ telemetry: { enabled: true } } as ResolvedOptions);
  const context = createContext();

  await expect(commands.__chromatic_waitForIdleNetwork(context, 1)).rejects.toThrow();
  await commands.__chromatic_reset();
  await expect(commands.__chromatic_waitForIdleNetwork(context, 1)).rejects.toThrow();

  expect(getCommandFailedEvents()).toHaveLength(2);
});

test("telemetry command failures are not tracked", async () => {
  vi.mocked(trackEvent).mockThrow(new Error("Mock error"));

  const commands = createCommands({ telemetry: { enabled: true } } as ResolvedOptions);
  const context = createContext();

  await expect(
    commands.__chromatic_telemetry(context, {
      eventType: "run_started",
      level: "info",
      payload: {},
    }),
  ).rejects.toThrow("Mock error");

  expect(getCommandFailedEvents()).toHaveLength(0);
});

function formatResourceArchives(archives: shared.ResourceArchive[]) {
  return JSON.stringify(
    archives.map((archive) => Object.keys(archive).map((url) => parseArchive(archive[url]))),
    null,
    2,
  );
}

function parseArchive(asset: shared.ArchiveResponse) {
  if ("error" in asset) {
    return asset;
  }

  return {
    ...asset,
    body: Buffer.from(asset.body).toString().trim().replace(/\s+/g, " "),
  };
}

function createContext() {
  return { sessionId: "session-1", project: { vitest: {} } } as unknown as BrowserCommandContext;
}

function getCommandFailedEvents() {
  return vi.mocked(trackEvent).mock.calls.filter(([event]) => event.eventType === "command_failed");
}
