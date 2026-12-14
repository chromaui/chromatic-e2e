import { takeSnapshot, waitForIdleNetwork, configure } from "@chromatic-com/vitest";
import { chromaticPlugin } from "@chromatic-com/vitest/plugin";
import { assertType, expectTypeOf, test } from "vitest";

type PluginOptions = NonNullable<Parameters<typeof chromaticPlugin>[0]>;

test("takeSnapshot", () => {
  expectTypeOf(takeSnapshot).toBeFunction();
  expectTypeOf(takeSnapshot).parameter(0).toEqualTypeOf<string | undefined>();
});

test("waitForIdleNetwork", () => {
  expectTypeOf(waitForIdleNetwork).toBeFunction();
  expectTypeOf(waitForIdleNetwork).parameter(0).toEqualTypeOf<number>();
});

test("configure", () => {
  expectTypeOf(configure).toBeFunction();

  expectTypeOf(configure).parameter(0).toHaveProperty("delay");
  expectTypeOf(configure).parameter(0).toHaveProperty("diffIncludeAntiAliasing");
  expectTypeOf(configure).parameter(0).toHaveProperty("diffThreshold");
  expectTypeOf(configure).parameter(0).toHaveProperty("disableAutoSnapshot");
  expectTypeOf(configure).parameter(0).toHaveProperty("forcedColors");
  expectTypeOf(configure).parameter(0).toHaveProperty("pauseAnimationAtEnd");
  expectTypeOf(configure).parameter(0).toHaveProperty("prefersReducedMotion");
  expectTypeOf(configure).parameter(0).toHaveProperty("resourceArchiveTimeout");
  expectTypeOf(configure).parameter(0).toHaveProperty("cropToViewport");
  expectTypeOf(configure).parameter(0).toHaveProperty("ignoreSelectors");

  // Options that are only available globally in plugin options
  expectTypeOf(configure).parameter(0).not.toHaveProperty("assetDomains");
  expectTypeOf(configure).parameter(0).not.toHaveProperty("tags");
  expectTypeOf(configure).parameter(0).not.toHaveProperty("outputDirectory");
  expectTypeOf(configure).parameter(0).not.toHaveProperty("idleNetworkInterval");
  expectTypeOf(configure).parameter(0).not.toHaveProperty("reporter");
});

test("chromaticPlugin", () => {
  expectTypeOf(chromaticPlugin).toBeFunction();

  expectTypeOf<PluginOptions>().not.toHaveProperty("somethingThatDoesNotExist");

  expectTypeOf<PluginOptions>().toHaveProperty("tags");
  expectTypeOf<PluginOptions>().toHaveProperty("outputDirectory");
  expectTypeOf<PluginOptions>().toHaveProperty("idleNetworkInterval");
  expectTypeOf<PluginOptions>().toHaveProperty("reporter");

  expectTypeOf<PluginOptions>().toHaveProperty("delay");
  expectTypeOf<PluginOptions>().toHaveProperty("diffIncludeAntiAliasing");
  expectTypeOf<PluginOptions>().toHaveProperty("diffThreshold");
  expectTypeOf<PluginOptions>().toHaveProperty("disableAutoSnapshot");
  expectTypeOf<PluginOptions>().toHaveProperty("forcedColors");
  expectTypeOf<PluginOptions>().toHaveProperty("pauseAnimationAtEnd");
  expectTypeOf<PluginOptions>().toHaveProperty("prefersReducedMotion");
  expectTypeOf<PluginOptions>().toHaveProperty("resourceArchiveTimeout");
  expectTypeOf<PluginOptions>().toHaveProperty("assetDomains");
  expectTypeOf<PluginOptions>().toHaveProperty("cropToViewport");
  expectTypeOf<PluginOptions>().toHaveProperty("ignoreSelectors");
});

test("chromaticPlugin({ reporter })", () => {
  type Reporter = PluginOptions["reporter"];

  assertType<Reporter>(true);
  assertType<Reporter>(false);
  assertType<Reporter>({ verbose: false });
  assertType<Reporter>({ enabled: true });
  assertType<Reporter>({ verbose: true, enabled: true });
  assertType<Reporter>({ verbose: false, enabled: false });
});
