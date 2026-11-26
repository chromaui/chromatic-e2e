/*
 * Runtime module importer for Storybook stories. This file runs in the browser.
 * See Builder-Vite's `internal_moduleImporter` from https://github.com/storybookjs/storybook/pull/37153
 */

import type { ModuleExports, ImportModule } from "storybook/internal/types";

interface StoriesFile {
  title: string;
  stories: ({ name: string } & Record<string, unknown>)[];
  [key: string]: unknown;
}

const RESERVED_EXPORTS = new Set(["default", "__namedExportsOrder"]);
const modules = new Map<string, Promise<ModuleExports>>();

// Story files are next to `iframe.html`. Capture its URL before rendering, as rendered snapshots
// replace the document, including any `<base href>`.
const STORIES_BASE_URL = document.baseURI;

/**
 * Module importer for Builder-Vite's `internal_moduleImporter` preset option. Storybook calls it
 * for every entry of `index.json` and for the preview file. Story files are not bundled: they are
 * fetched at runtime, relative to `iframe.html`, so the prebuilt Storybook can load stories that
 * didn't exist at build time. Everything else, like the preview file, is imported from the build.
 *
 * The `importPath` is relative to the project root, e.g. `./test-results/chromatic-archives/x.stories.json`,
 * so that it matches the story file IDs that TurboSnap reports. Story files are copied next to
 * `iframe.html`, so only the filename is used for fetching.
 */
export const importModule: ImportModule = (importPath, importFn) => {
  if (!importPath.endsWith(".stories.json")) {
    return importFn(importPath);
  }

  let module = modules.get(importPath);

  if (!module) {
    module = loadStoriesFile(importPath);
    modules.set(importPath, module);

    // Allow retrying failed requests
    module.catch(() => modules.delete(importPath));
  }

  return module;
};

async function loadStoriesFile(path: string): Promise<ModuleExports> {
  const filename = path.slice(path.lastIndexOf("/") + 1);
  const url = new URL(`./${filename}`, STORIES_BASE_URL);
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(
      `Failed to load stories file "${path}": ${response.status} ${response.statusText}`,
    );
  }

  return toCsfModule(await response.json());
}

/**
 * Converts stories file into CSF module exports, matching what `@storybook/preset-server-webpack`'s
 * loader compiled at build time.
 *
 * Story exports are keyed by story name. Story IDs come from `parameters.__id`, and the name keeps
 * Storybook's fallback ID equal to the indexer's, as both derive it via `storyNameFromExport`.
 */
export function toCsfModule(file: StoriesFile): ModuleExports {
  const { title, stories, ...meta } = file;
  const exports: ModuleExports = { default: { title, ...meta } };

  for (const story of stories) {
    const key = RESERVED_EXPORTS.has(story.name) ? `_${story.name}` : story.name;
    exports[key] = story;
  }

  return exports;
}
