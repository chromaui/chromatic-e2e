import { assert, expect } from "vitest";

import { test } from "./utils/browser";

test.override({ url: "/scroll-containers" });

// See https://github.com/chromaui/chromatic-e2e/issues/453
test("captures scroll position of nested scroll container", async () => {
  const pane = document.querySelector("#pane");
  assert(pane, "Expected #pane to exist");

  pane.scrollTop = 600;
  pane.scrollLeft = 240;

  expect(pane.scrollTop).toBe(600);
  expect(pane.scrollLeft).toBe(240);
});
