import { expect, test } from "../src";

// See https://github.com/chromaui/chromatic-e2e/issues/453
test("captures scroll position of nested scroll container", async ({ page }) => {
  await page.goto("/scroll-containers");

  await page.locator("#pane").evaluate((pane) => {
    pane.scrollTop = 600;
    pane.scrollLeft = 240;
  });

  await expect(page.getByText("Scrolled to 600x240")).toBeInViewport();
});
