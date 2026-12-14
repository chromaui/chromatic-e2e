import { existsSync, readFileSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";

import {
  isCSSRequest,
  type TestCase,
  type TestModule,
  type Vite,
  type Vitest,
  type Reporter,
} from "vitest/node";

import type { ResolvedOptions } from "../types";
import { trackEvent } from "./telemetry";

const REPORTER_NAME = "chromatic-webpack-stats-reporter";
const VIRTUAL_MODULE_PREFIX = "\0";

/**
 * Virtual modules of `@storybook/builder-vite`, named the way its stats plugin writes them.
 * The app entry imports the stories module, and the stories module imports every story file.
 * Chromatic CLI recognizes story files by this chain.
 *
 * @see https://github.com/storybookjs/storybook/blob/next/code/builders/builder-vite/src/plugins/webpack-stats-plugin.ts
 * @see https://github.com/chromaui/chromatic-cli/blob/main/node-src/lib/turbosnap/v1/getDependentStoryFiles.ts
 * @see https://github.com/chromaui/chromatic-cli/blob/main/node-src/lib/turbosnap/v2/storyDetection.ts
 */
const VITE_APP_FILE = "/virtual:/@storybook/builder-vite/vite-app.js";
const VITE_STORIES_FILE = "/virtual:/@storybook/builder-vite/storybook-stories.js";

interface Options {
  /** Full resolved path to the `preview-stats.json` file */
  outputFile: string;

  /** Resolved plugin options */
  pluginOptions: ResolvedOptions;
}

/** Path to a Story file, for example `.vitest/chromatic/chromatic-archives/test-button-0.stories.json` */
type StoryFilePath = string;

/** See https://github.com/chromaui/chromatic-cli/blob/145a5e295dde21042e96396c7e004f250d842182/bin-src/types.ts#L265-L276 */
export interface Module {
  id: string;
  name: string;
  reasons: { moduleName: string }[];
}

/**
 * Custom Vitest test reporter to write `preview-stats.json` file for TurboSnap
 */
export class WebpackStatsReporter implements Reporter {
  public name = REPORTER_NAME;

  private constructor(
    private ctx: Vitest,
    private options: Options,
    private moduleIdsToStoryFiles = new Map<TestModule["moduleId"], Set<StoryFilePath>>(),
  ) {}

  /**
   * Add `WebpackStatsReporter` to Vitest reporters unless it's already included.
   */
  static apply(ctx: Vitest, pluginOptions: ResolvedOptions) {
    const exists = ctx.config.reporters.some(isWebpackStatsReporter);

    if (!exists) {
      const filename = [
        "preview-stats",
        ctx.config.shard && `-${ctx.config.shard.index}-${ctx.config.shard.count}`,
        ".json",
      ]
        .filter(Boolean)
        .join("");

      const outputFile = resolve(ctx.config.root, pluginOptions.outputDirectory, filename);

      ctx.config.reporters.push(new WebpackStatsReporter(ctx, { outputFile, pluginOptions }));
    }
  }

  /**
   * Custom reporter life-cycle called when `*.stories.json` is written to file system.
   */
  static onStoryFileWrite(ctx: Vitest, testCase: TestCase, storyFilePath: StoryFilePath) {
    const reporter = ctx.config.reporters.find(isWebpackStatsReporter);

    reporter?._onStoryFileWrite(testCase, storyFilePath);
  }

  /**
   * Collect Story files written per each test module during test run
   */
  private _onStoryFileWrite(testCase: TestCase, storyFilePath: StoryFilePath) {
    const moduleId = testCase.module.moduleId;

    let entry = this.moduleIdsToStoryFiles.get(moduleId);

    if (!entry) {
      entry = new Set<StoryFilePath>();
      this.moduleIdsToStoryFiles.set(moduleId, entry);
    }

    entry.add(storyFilePath);
  }

  async onTestRunStart() {
    await rm(this.options.outputFile, { force: true });

    this.moduleIdsToStoryFiles.clear();
  }

  async onTestRunEnd(testModules: readonly TestModule[]) {
    try {
      await this.writePreviewStats(testModules);
    } catch (error) {
      trackEvent(
        {
          eventType: "turbosnap_error",
          level: "error",
          payload: { operation: "write-stats", error },
        },
        this.ctx,
        this.options.pluginOptions,
      );

      throw error;
    }
  }

  /**
   * Generate `preview-stats.json` from collected Story files and their dependent test modules
   */
  private async writePreviewStats(testModules: readonly TestModule[]) {
    const statsMap = new Map<Module["id"], Module>();

    // Add `vite-app.js` → `storybook-stories.js`
    if (this.moduleIdsToStoryFiles.size > 0) {
      statsMap.set(VITE_STORIES_FILE, {
        id: VITE_STORIES_FILE,
        name: VITE_STORIES_FILE,
        reasons: [{ moduleName: VITE_APP_FILE }],
      });
    }

    for (const testModule of testModules) {
      const storyFiles = this.moduleIdsToStoryFiles.get(testModule.moduleId);

      // onTestRunEnd will contain all projects, even the JSDOM tests. These test modules don't have stories written.
      if (!storyFiles || storyFiles.size === 0) {
        continue;
      }

      const vite = testModule.project.browser?.vite;

      // This is more of a typescript required check at this point
      if (!vite) {
        continue;
      }

      const id = this.normalize(testModule.moduleId);
      const additionalModules: { id: string; isInModuleGraph?: boolean }[] = [];

      // Test module is imported by all its story files
      statsMap.set(id, this.createStatsMapModule(id, [...storyFiles]));

      // Add `storybook-stories.js` → story file. The `id` is reported to Chromatic and must match
      // `importPath` in `index.json`. The `name` must match the test module's reasons.
      for (const storyFile of storyFiles) {
        const name = this.normalize(storyFile);
        const storyFileId = `./${name}`;

        statsMap.set(storyFileId, {
          id: storyFileId,
          name,
          reasons: [{ moduleName: VITE_STORIES_FILE }],
        });
      }

      // Test module depends on Vitest config
      const configFile = testModule.project.vite.config.configFile;

      if (configFile) {
        additionalModules.push({ id: configFile, isInModuleGraph: false });
      }

      // Test module depends on setup files
      for (const setupFile of testModule.project.config.setupFiles) {
        additionalModules.push({ id: setupFile, isInModuleGraph: true });
      }

      this.addModule(
        testModule.moduleId,
        statsMap,
        vite.moduleGraph,
        vite.config.cacheDir,
        new Set<NonNullable<Vite.ModuleNode["id"]>>(),
        additionalModules,
      );
    }

    if (!existsSync(dirname(this.options.outputFile))) {
      await mkdir(dirname(this.options.outputFile), { recursive: true });
    }

    await writeFile(
      this.options.outputFile,
      JSON.stringify({ modules: Array.from(statsMap.values()) }, null, 2),
      "utf-8",
    );
  }

  private addModule(
    id: NonNullable<Vite.ModuleNode["id"]>,
    statsMap: Map<Module["id"], Module>,
    moduleGraph: Vite.ModuleGraph,
    cacheDir: Vite.ResolvedConfig["cacheDir"],
    visited: Set<NonNullable<Vite.ModuleNode["id"]>>,
    additionalModules: { id: string; isInModuleGraph?: boolean }[] = [],
  ) {
    if (visited.has(id)) {
      return;
    }
    visited.add(id);

    const mod = moduleGraph.getModuleById(id);

    if (!mod) {
      return this.ctx.logger.error(
        `[chromatic] Could not find module for id ${id}. Excluding from TurboSnap.`,
      );
    }

    // Modules returned by `getModuleById` always have an `id`
    const modId = mod.id ?? id;
    const importedModules = [...additionalModules];

    for (const imported of mod.importedModules) {
      // File-only entries have no `id`, e.g. Sass partials and CSS `@import`s
      if (imported.id == null) {
        if (imported.file) {
          // Tailwind's content scanner watches every single file in the project by default.
          // It marks CSS files as dependent on every file in the project (even .github/workflows/ci.yml).
          // Cut the import chain early when a CSS file imports a non-CSS file.
          if (mod.file && isCSSRequest(mod.file) && !isCSSRequest(imported.file)) {
            continue;
          }
          importedModules.push({ id: imported.file, isInModuleGraph: false });
        }
        continue;
      }

      const isOptimizedDependency = imported.id.startsWith(cacheDir);

      if (!isOptimizedDependency) {
        importedModules.push({ id: imported.id, isInModuleGraph: true });
        continue;
      }

      // It's optimized dependency, remap it back to sources.
      // Do not include the optimized dependency entry itself.
      importedModules.push(...resolveOptimizedDependencySources(imported, cacheDir, visited));
    }

    for (const imported of importedModules) {
      // Skip virtual modules
      if (imported.id.startsWith(VIRTUAL_MODULE_PREFIX)) {
        continue;
      }

      if (imported.isInModuleGraph) {
        this.addModule(imported.id, statsMap, moduleGraph, cacheDir, visited);
      }

      const depId = this.normalize(imported.id);
      const entry = statsMap.get(depId);

      if (!entry) {
        statsMap.set(depId, this.createStatsMapModule(depId, [modId]));
        continue;
      }

      const moduleName = this.normalize(modId);

      if (!entry.reasons.find((reason) => reason.moduleName === moduleName)) {
        entry.reasons.push({ moduleName });
      }
    }
  }

  private createStatsMapModule(filename: string, importers: string[]): Module {
    return {
      id: filename,
      name: filename,
      reasons: importers.map((importer) => ({ moduleName: this.normalize(importer) })),
    };
  }

  private normalize(filePath: string) {
    return (
      // Relative to where Chromatic CLI runs, not the Vitest `root`. Chromatic CLI resolves the
      // paths from its working directory, and the generated Storybook uses the same base.
      relative(process.cwd(), filePath)
        // Windows \\ to /
        .replaceAll(sep, "/")
        // Remove query parameters to make filenames comparable against git
        .split("?")[0]
    );
  }
}

function isWebpackStatsReporter(
  reporter: Vitest["config"]["reporters"][number],
): reporter is WebpackStatsReporter {
  return "name" in reporter && reporter.name === REPORTER_NAME;
}

/**
 * Resolve an optimized dependency chunk back to the source files it was bundled from.
 *
 * @example
 * ```
 * Input: `node_modules/.vite/vitest/<hash>/deps/some-dependency.js`
 *
 * Output:
 * - `node_modules/some-dependency/dist/index.js`
 * - `node_modules/some-dependency/dist/something.js`
 * - `node_modules/transitive-dependency-of-some-dependency/dist/index.js`
 * - `node_modules/transitive-dependency-of-some-dependency/dist/something-more.js`
 * ```
 */
function resolveOptimizedDependencySources(
  mod: Vite.ModuleNode,
  cacheDir: Vite.ResolvedConfig["cacheDir"],
  visited: Set<NonNullable<Vite.ModuleNode["id"]>>,
): { id: string; isInModuleGraph: boolean }[] {
  if (mod.id == null || visited.has(mod.id)) {
    return [];
  }
  visited.add(mod.id);

  const sources = getChunkSources(mod.id, mod.transformResult?.map, cacheDir).map((id) => ({
    id,

    // These entries are not in module graph as they were bundled
    isInModuleGraph: false,
  }));

  for (const imported of mod.importedModules) {
    // File-only entries have no `id`, fall back to their file path
    if (imported.id == null) {
      if (imported.file) {
        sources.push({ id: imported.file, isInModuleGraph: false });
      }
      continue;
    }

    if (imported.id.startsWith(VIRTUAL_MODULE_PREFIX)) {
      continue;
    }

    if (imported.id.startsWith(cacheDir)) {
      sources.push(...resolveOptimizedDependencySources(imported, cacheDir, visited));
    } else {
      // Module externalized from the bundle, e.g. `vitest` itself. It's a real
      // module graph node, so it will be traversed normally.
      sources.push({ id: imported.id, isInModuleGraph: true });
    }
  }

  return sources;
}

function getChunkSources(
  id: NonNullable<Vite.ModuleNode["id"]>,
  transformMap: unknown,
  cacheDir: Vite.ResolvedConfig["cacheDir"],
) {
  const sources = resolveMapSources(id, transformMap, cacheDir);

  if (sources.length) {
    return sources;
  }

  // Transform result doesn't always hold a source map.
  // Fallback to check if file system has one.
  try {
    const diskMap = JSON.parse(readFileSync(`${id.split("?")[0]}.map`, "utf-8"));

    return resolveMapSources(id, diskMap, cacheDir);
  } catch {
    return [];
  }
}

function resolveMapSources(
  id: NonNullable<Vite.ModuleNode["id"]>,
  map: unknown,
  cacheDir: Vite.ResolvedConfig["cacheDir"],
): string[] {
  if (!map || typeof map !== "object" || !("sources" in map) || !Array.isArray(map.sources)) {
    return [];
  }

  return map.sources.flatMap((source) => {
    if (typeof source !== "string" || source.startsWith(VIRTUAL_MODULE_PREFIX)) {
      return [];
    }

    const resolved = resolve(dirname(id), source).replaceAll(sep, "/");

    // Sources must point outside the cache directory — e.g. an identity
    // sourcemap points the chunk back at itself, which is not a real source
    if (resolved.startsWith(cacheDir)) {
      return [];
    }

    return [resolved];
  });
}

/**
 * Merge multiple `preview-stats.json` files into a single one.
 * When Vitest is run with `--shard` option, each stat file will have
 * unique filenames like `preview-stats-1-4.json` and `preview-stats-2-4.json`.
 *
 * This helper will read all files matching this pattern and output a single `preview-stats.json`
 * containing merged stats.
 */
export async function mergePreviewStats(options: { root: string; outputDirectory: string }) {
  const outputDirectory = resolve(options.root, options.outputDirectory);
  const merged = new Map<Module["id"], Module>();

  for (const filename of await readdir(outputDirectory)) {
    if (filename.startsWith("preview-stats") && filename.endsWith(".json")) {
      const fullFilename = resolve(outputDirectory, filename);
      const stats: { modules: Module[] } = JSON.parse(await readFile(fullFilename, "utf-8"));

      for (const mod of stats.modules) {
        const previous = merged.get(mod.id);

        if (previous) {
          for (const reason of mod.reasons) {
            if (!previous.reasons.some((r) => r.moduleName === reason.moduleName)) {
              previous.reasons.push(reason);
            }
          }
        } else {
          merged.set(mod.id, mod);
        }
      }

      await rm(fullFilename);
    }
  }

  await writeFile(
    resolve(outputDirectory, "preview-stats.json"),
    JSON.stringify({ modules: Array.from(merged.values()) }, null, 2),
    "utf-8",
  );
}
