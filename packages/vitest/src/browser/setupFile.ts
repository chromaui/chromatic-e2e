import { afterEach, beforeEach, inject } from "vitest";
import { commands } from "vitest/browser";

import type {} from "../node/commands";
import type {} from "../node/plugin";
import { type InternalTestContext } from "../types";
import { takeSnapshot } from "./public/takeSnapshot";
import { waitForIdleNetwork } from "./public/waitForIdleNetwork";
import { trackEvent } from "./telemetry";

// Destructuring the context is important, so that possible user-provided fixtures work too
beforeEach<InternalTestContext>(async ({ task }) => {
  const options = inject("__chromatic_options");

  if (options.tags) {
    // If user has defined plugin tags we register only the tests that match those tags
    const hasMatchingTag = task.tags?.some((tag) => options.tags?.includes(tag));

    if (!hasMatchingTag) {
      task.meta.__chromatic_isRegistered = false;
      return cleanup;
    }
  }

  task.meta.__chromatic_isRegistered = true;
  task.meta.__chromatic_isTakeSnapshotCalled = false;

  // disableAutoSnapshot may already be defined by module or suite level configure()
  task.meta.__chromatic_options ||= {};
  task.meta.__chromatic_options.disableAutoSnapshot ??= options.disableAutoSnapshot;
  task.meta.__chromatic_options.resourceArchiveTimeout ??= options.resourceArchiveTimeout;

  await commands.__chromatic_interceptFetch();

  // This runs after any user-defined afterEach hooks
  return async function beforeEachCleanup() {
    // These can be overriden during test run too
    const {
      __chromatic_isTakeSnapshotCalled: isTakeSnapshotCalled,
      __chromatic_pendingTakeSnapshots: pendingTakeSnapshots,
      __chromatic_isRegistered: isRegistered,
    } = task.meta;

    if (!isRegistered) {
      return cleanup();
    }

    if (pendingTakeSnapshots?.length) {
      throw new PendingSnapshotsError(pendingTakeSnapshots);
    }

    // Bail out early if it's detected that no snapshots were taken
    if (!isTakeSnapshotCalled) {
      await commands.__chromatic_stopWithoutSnapshots(task.id);

      return cleanup();
    }

    await commands.__chromatic_writeTestResult(task.id, task.meta.__chromatic_options);

    return cleanup();
  };

  /**
   * Clean internal task meta so that it doesn't show up on Vitest's reporters
   */
  function cleanup() {
    task.meta.__chromatic_options = undefined;
    task.meta.__chromatic_isTakeSnapshotCalled = undefined;
    task.meta.__chromatic_isRegistered = undefined;
    task.meta.__chromatic_pendingTakeSnapshots = undefined;
  }
});

// This runs before any user-defined afterEach hooks
afterEach<InternalTestContext>(async ({ task }) => {
  // These can be overriden during test run too
  const {
    __chromatic_options: options,
    __chromatic_pendingTakeSnapshots: pendingTakeSnapshots,
    __chromatic_isRegistered: isRegistered,
  } = task.meta;

  if (!isRegistered || !options) {
    return;
  }

  if (pendingTakeSnapshots?.length) {
    throw new PendingSnapshotsError(pendingTakeSnapshots);
  }

  // `configure()` during test run may have reset it to `undefined`, so fall back to plugin's resolved value
  const resourceArchiveTimeout =
    options.resourceArchiveTimeout ?? inject("__chromatic_options").resourceArchiveTimeout;

  if (resourceArchiveTimeout !== 0) {
    await document.fonts.ready;
    await waitForIdleNetwork(resourceArchiveTimeout, { _internal: true });
  }

  // Take automatic snapshot
  if (!options.disableAutoSnapshot) {
    await takeSnapshot(undefined, { isAutomaticSnapshot: true });
  }
});

class PendingSnapshotsError extends AggregateError {
  constructor(public pendingCalls: Array<{ error: Error }>) {
    super(
      pendingCalls.map((call) => call.error),
      `${pendingCalls.length} unawaited takeSnapshot() call(s)`,
    );
    this.name = "PendingSnapshotsError";

    trackEvent({
      eventType: "take_snapshot_invalid_call",
      level: "error",
      payload: {
        isAwaited: false,
        isInsideTest: true,
        isRegisteredTest: true,
      },
    });
  }
}
