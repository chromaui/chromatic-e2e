# chromatic-playwright

## 1.1.3

### Patch Changes

- 6586f53: Fix: Restore scroll positions of nested scroll containers in archived snapshots

## 1.1.2

### Patch Changes

- f653a20: Fix: pick snapshot of selected viewport
- 5101534: Fix: Keep `var()` shorthands overridden by a later longhand in `<style>` elements

## 1.1.1

### Patch Changes

- ad54cbe: Fix: Update Storybook to v11
- 83daca8: Fix: Replace `@chromaui/rrweb-snapshot` fork with upstream `rrweb-snapshot`

## 1.1.0

### Minor Changes

- 6e57555: Feat: Pre-built Storybook instead of depending on storybook npm package

## 1.0.0

### Major Changes

- 7043438: Feat: Stable v1 release

### Patch Changes

- 84b67ad: Fix: Restore support for `projects[].use.viewport`

## 0.15.0

### Minor Changes

- 0f24a4a: Feat: Convert all packages to ESM-only, require Node.js 22

## 0.14.12

### Patch Changes

- b0022b4: Fix: Remove unused Segment dependency

## 0.14.11

### Patch Changes

- 2993acf: Fix `Module not found: Error: Can't resolve 'storybook/internal/csf'` when the archive Storybook is built in a project where `storybook` is not reachable from the project root (e.g. pnpm, regardless of the `hoist` setting). Webpack now falls back to resolving `storybook/*` imports from the `storybook` install these packages depend on.
- 0994e2e: Feat: add support for setting `colorScheme`

## 0.14.10

### Patch Changes

- 161a994: Fix: Preserve asset extension when handling query params

## 0.14.9

### Patch Changes

- 6837593: Fix: Prevent duplicate story ids by allowing multiple projects to overwrite each others results like before

## 0.14.8

### Patch Changes

- f1ba7f9: Fix: Snapshot script fails when Javascript is disabled

## 0.14.7

### Patch Changes

- f95b82a: Fix: Hide unrelevant Storybook options

## 0.14.6

### Patch Changes

- daa3ffe: Fix: Wait for browser module to define `__chromatic_takeSnapshot` before invoking it

## 0.14.5

### Patch Changes

- 6ad0961: Fix archived responsive image replay by stripping stale `img.srcset` and `img.sizes` after the captured image asset has been resolved.

## 0.14.4

### Patch Changes

- 235a8b1: Fix: Trim newlines from story titles
- d7656e7: Fix: Prevent Storybook load failure for non-ASCII story names

## 0.14.3

### Patch Changes

- c7d8eab: Fix: Avoid crashing on deeply nested DOMs

## 0.14.2

### Patch Changes

- 6fa75b9: Fix: Public API typings

## 0.14.1

### Patch Changes

- 9da7ecc: Fix: Proper browser entrypoint

## 0.14.0

### Minor Changes

- f16ce4e: Feat: Capture contents of iframes

## 0.13.4

### Patch Changes

- 5a0b4e4: Fix: Use Storybook viewport globals (#339)

## 0.13.3

### Patch Changes

- 8b326f5: Fix: Preserve CSS pseudo states in snapshots

## 0.13.2

### Patch Changes

- 3c5f422: Fix: Resolve viewport from when snapshot is taken
- 95c1b23: Fix: don't inline playwright types

## 0.13.1

### Patch Changes

- 4acea24: Include missing packages in embedded directory

## 0.13.0

### Minor Changes

- bf9e686: upgrade storybook to latest

### Patch Changes

- ea271c9: upgrade eslint
- c9d9d6a: improve CI release flow
- ea271c9: remove sourcemaps and stop minifying distributed code

## 0.12.8

### Patch Changes

- b46f181: Always use forward slashes when rebuilding asset paths

## 0.12.7

### Patch Changes

- c40badc: Improvements to windows compatibility in archive creation

## 0.12.6

### Patch Changes

- 127011b: Sanitize localhost hostname from base element URL in archived snapshots

## 0.12.5

### Patch Changes

- 5f63d70: Sanitize newlines in snapshot archive filenames

## 0.12.4

### Patch Changes

- 0f0ef62: pin Storybook to 8.5.x to fix the error with the `server-webpack5` mismatch with version 8.6 and above

## 0.12.3

### Patch Changes

- de3b345: upgrade rrweb

## 0.12.2

### Patch Changes

- c16a1e2: follow redirects for 303 http response status codes

## 0.12.1

### Patch Changes

- 6fd27b1: Archive `use` tags to support SVGs

## 0.12.0

### Minor Changes

- fa22af9: snapshot the contents of canvas elements

## 0.11.3

### Patch Changes

- 3d17bb6: Update Storybook Dependencies to 8.6.0

## 0.11.2

### Patch Changes

- 4996f83: Blob-url post-processing passed as a template string instead of a function

## 0.11.1

### Patch Changes

- 80b5fdf: blob URLs supported in AMD

## 0.11.0

### Minor Changes

- 73ea103: Support for blob URL images in Playwright

## 0.10.2

### Patch Changes

- 57ef80c: Fix to truncate filename based on byte size

## 0.10.1

### Patch Changes

- f78e3ce: Add support for AMD module-based web pages

## 0.10.0

### Minor Changes

- 86a0672: Picture tags are archived

## 0.9.0

### Minor Changes

- c6ca75f: Add support for Chromatic custom ignore selectors.
- 8885d9c: Rename Chromatic `ignore` parameter to `ignoreSelectors`

## 0.8.0

### Minor Changes

- f2f800f: Support constructable stylesheets in shadow DOM elements

## 0.7.0

### Minor Changes

- 23635f7: Support using httpCredentials in Playwright global config for basic authentication

## 0.6.18

### Patch Changes

- aa60b5a: Binary path to Storybook robustly handles multiple locations

## 0.6.17

### Patch Changes

- 65e4d14: Fix ENAMETOOLONG errors by truncating snapshot and stories file names to ensure they are not too long to be written to the file system

## 0.6.16

### Patch Changes

- 6144340: - Use the configured `downloadsFolder` in Cypress as the output dir for archives
  - Move Playwright-related path logic out of the shared package into the Playwright package

## 0.6.15

### Patch Changes

- 13b56be: Pass Cypress archive along instead of re-bufferizing; refactored resource-archiving code slightly

## 0.6.14

### Patch Changes

- baa7427: We have one additional file that needs to be excluded for E2E target storybooks to render correctly.

## 0.6.13

### Patch Changes

- 721bc9e: Snapshots are stored in-memory to avoid overwhelming reporters

## 0.6.12

### Patch Changes

- 2550ec8: pin rrweb-snapshot version

## 0.6.11

### Patch Changes

- f7ca223: update storybook dependencies

## 0.6.10

### Patch Changes

- 93157ec: Fix EISDIR errors caused by file and directory names colliding when writing archived assets to disk

## 0.6.9

### Patch Changes

- c43302c: Update for Storybook target

## 0.6.8

### Patch Changes

- 92ffd6b: Support Storybook as target for E2E tests by renaming reserved Storybook filenames to avoid collisions during archival

## 0.6.7

### Patch Changes

- b2ef21f: Renamed the `save` function to `chromaticSnapshot` in our Playwright test fixture to avoid accidental overrides from user fixtures

## 0.6.6

### Patch Changes

- 57adc20: expose `cropToViewport` Chromatic config option

## 0.6.5

### Patch Changes

- f7fbfc2: Bump on the Storybook Dependencies

## 0.6.4

### Patch Changes

- fdca8a3: fix ESM build

## 0.6.3

### Patch Changes

- 72e0f0b: fix error handling within scripts to be less noisy

## 0.6.2

### Patch Changes

- e23f703: fix DTS build to ensure type declarations exist

## 0.6.1

### Patch Changes

- ea4e596: set default output dir correctly for each test framework, which removes the need for setting the `CHROMATIC_ARCHIVE_LOCATION` env var for Cypress

## 0.6.0

### Minor Changes

- 2425e3a: add support for viewports

## 0.5.5

### Patch Changes

- cf0911d: fix to find the html element node on snapshots without a doctype node

## 0.5.4

### Patch Changes

- 657c3c0: Story names now include the file name and other containing information, instead of just the test title

## 0.5.3

### Patch Changes

- 1303e8c: upgrade rrweb

## 0.5.2

### Patch Changes

- aa7c02a: directly depend on storybook and related packages

## 0.5.1

### Patch Changes

- ff70ca2: publish new packages

## 0.4.1

### Patch Changes

- 59c48db: fix asset mapping of link tags

## 0.4.0

### Minor Changes

- 0f7e98f: add exports for the archive storybook scripts so that they can be invoked from the CLI

## 0.3.1

### Patch Changes

- 59d2b20: remove the iframe currently used to render the snapshot

## 0.3.0

### Minor Changes

- 21b691d: depend on storybook instead of @storybook/cli

## 0.2.0

### Minor Changes

- df06cbe: - introduce `chromatic-playwright` package
  - update function and parameter names: https://github.com/chromaui/chromatic-e2e/pull/58
  - use fullscreen layout for Storybook: https://github.com/chromaui/chromatic-e2e/pull/64
