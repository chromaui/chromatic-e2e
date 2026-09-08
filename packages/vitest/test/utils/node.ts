// v8 ignore file

import { resolve } from "node:path";
import { Writable } from "node:stream";
import { stripVTControlCharacters } from "node:util";

import { playwright } from "@vitest/browser-playwright";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { type Mock, vi } from "vitest";
import { type ViteUserConfig } from "vitest/config";
import {
  type CliOptions,
  createVitest,
  type InlineConfig,
  startVitest,
  type TestSequencer,
  version as vitestVersion,
  type TestSpecification,
} from "vitest/node";

import { chromaticPlugin } from "../../src/node/plugin";
import { TELEMETRY_URL, type WireTelemetryEvent } from "../../src/node/telemetry";

export function getBrowserConfig(name = "chromium") {
  return {
    enabled: true,
    headless: true,
    screenshotFailures: false,
    provider: playwright(),
    instances: [{ browser: "chromium", name }],
  } satisfies NonNullable<InlineConfig["browser"]>;
}

export async function runFixture(
  {
    stdout,
    plugins,
    ...options
  }: CliOptions & { stdout?: "inherit"; plugins?: ViteUserConfig["plugins"] },
  pluginOptions: Parameters<typeof chromaticPlugin>[0] | { disabled: true } = {},
) {
  const { streams, getOutput } = createOutputStreams();

  const vitest = await startVitest(
    "test",
    [],
    // Use `config: 'auto-discover'` to make Vitest look for config file from root
    options.config === "auto-discover"
      ? { config: undefined, root: options.root }
      : { config: options.config ?? false },
    {
      publicDir: resolve(import.meta.dirname, "../fixtures/public-dir"),
      plugins: [
        ...(plugins ?? []),
        "disabled" in pluginOptions ? suiteImportPlugin() : chromaticPlugin(pluginOptions),
      ],
      test: {
        watch: false,
        root: resolve(import.meta.dirname, "../fixtures"),
        browser: getBrowserConfig(),
        ...options,
      },
    },
    stdout === "inherit" ? {} : streams,
  );
  await vitest.close();

  return getOutput();

  function suiteImportPlugin() {
    return {
      name: "test:suite-import-rewrite",
      enforce: "pre",
      config() {
        // vitest/suite is available in 4.0 only. Importing it in 4.1 logs error, in 5.0 it's removed.
        if (!vitestVersion.startsWith("4.0")) {
          return { resolve: { alias: { "vitest/suite": "vitest" } } };
        }
      },
    };
  }
}

export async function getResolvedConfig(
  options: InlineConfig & { shard?: string } = {},
  pluginOptions: Parameters<typeof chromaticPlugin>[0] = {},
) {
  const vitest = await createVitest(
    "test",
    { config: false, watch: false },
    {
      plugins: [chromaticPlugin(pluginOptions)],
      test: { ...options, browser: options.browser || getBrowserConfig() },
    },
    createOutputStreams().streams,
  );
  await vitest.close();

  return vitest.projects[0].config;
}

export function createOutputStreams() {
  const stdout = vi.fn().mockImplementation((_chunk, _encoding, _callback) => _callback?.());
  const stderr = vi.fn().mockImplementation((_chunk, _encoding, _callback) => _callback?.());

  return {
    streams: { stdout: new Writable({ write: stdout }), stderr: new Writable({ write: stderr }) },
    getOutput: () => ({ stdout: formatStreamCalls(stdout), stderr: formatStreamCalls(stderr) }),
  };
}

function formatStreamCalls({ mock }: Mock) {
  return stripVTControlCharacters(mock.calls.map(([chunk]) => chunk).join("")).trimEnd();
}

/** Run test files in stable order */
export class StableTestFileOrderSorter implements TestSequencer {
  sort(files: TestSpecification[]) {
    return files.sort((a, b) => a.moduleId.localeCompare(b.moduleId));
  }

  shard(files: TestSpecification[]) {
    const shard = files[0]?.project?.config?.shard;

    if (!shard) {
      return files;
    }

    if (shard.count !== files.length) {
      throw new Error(`Not Implemented: StableTestFileOrderSorter has simple sharding support.`);
    }

    return [files[shard.index - 1]];
  }
}

export function isVitest5() {
  return vitestVersion.startsWith("5.");
}

export function setupTelemetryServer(_server?: ReturnType<typeof setupServer>) {
  const server = _server || setupServer();
  const onRequest = vi.fn<(event: WireTelemetryEvent) => void>();

  server.listen({ onUnhandledRequest: "warn" });

  server.use(
    http.post<undefined, WireTelemetryEvent>(
      `${TELEMETRY_URL}/telemetry/v1/vitest/events`,
      async ({ request }) => {
        onRequest(await request.json());
        return HttpResponse.json({ ok: true });
      },
    ),
  );

  process.env.CHROMATIC_DISABLE_TELEMETRY = "0";

  function cleanup() {
    process.env.CHROMATIC_DISABLE_TELEMETRY = "1";

    server.resetHandlers();
    server.close();
  }

  return { server, onRequest, cleanup };
}
