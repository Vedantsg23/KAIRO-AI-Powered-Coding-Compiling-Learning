import { skipBoot, test, expect } from "./helpers";

// The KAIRO coaster: the pipeline tour's comic roller coaster, and the coaster
// drop that opens the workspace.

test("your code rides the coaster through the pipeline tour", async ({ page }) => {
  await page.goto("/");
  const tour = page.getByTestId("pipeline-tour");
  const coaster = page.getByTestId("coaster");
  await expect(coaster).toBeAttached();
  await page.getByTestId("login-page").evaluate((el) => {
    const start = document.querySelector<HTMLElement>('[data-testid="pipeline-tour"]')!.offsetTop;
    el.scrollTo(0, start);
  });
  await expect(coaster).toHaveAttribute("data-stop", "CODE");
  await expect(coaster).toBeVisible();
  const cart = coaster.locator(".k-coaster-cart");
  const atStart = await cart.getAttribute("transform");
  // At a stop, the stop's comic sound pops up.
  const sound = coaster.locator('.k-coaster-burst[data-on="true"]');
  await expect(sound).toHaveText("TAP TAP!");

  // Jump past the loop: the cart rides there and waits at the stop.
  const steps = page.getByRole("navigation", { name: "Pipeline steps" }).first();
  await steps.getByRole("button", { name: /^EXPLAIN/ }).click();
  await expect(tour).toHaveAttribute("data-step", "EXPLAIN", { timeout: 10_000 });
  await expect(coaster).toHaveAttribute("data-stop", "EXPLAIN");
  await expect(sound).toHaveText("AHA!", { timeout: 10_000 });
  expect(await cart.getAttribute("transform")).not.toBe(atStart);
  await expect(coaster.locator('.k-coaster-stop[data-state="done"]')).toHaveCount(3);
  await expect(coaster.locator('.k-coaster-stop[data-state="now"]')).toContainText("EXPLAIN");

  // And on to the end of the ride.
  await steps.getByRole("button", { name: /^VERIFY/ }).click();
  await expect(coaster).toHaveAttribute("data-stop", "VERIFY", { timeout: 10_000 });
  await expect(sound).toHaveText(/DING!/, { timeout: 10_000 });
});

test("launching the workspace is a coaster drop", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("login-name").fill("Asha");
  await page.getByTestId("login-enter").click();
  const drop = page.getByTestId("curtain");
  await expect(drop).toBeAttached();
  await expect(drop).toContainText("WHOOSH!");
  await expect(page.getByTestId("workspace")).toBeVisible({ timeout: 30_000 });
  // It never takes a click, and it is gone once the workspace is open.
  await expect(drop).toHaveCount(0);
});

test("with motion off the coaster stands still, parked at VERIFY", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await skipBoot(page);
  await page.goto("/");
  const coaster = page.getByTestId("coaster");
  await expect(coaster).toHaveAttribute("data-still", "true");
  await expect(coaster).toHaveAttribute("data-stop", "VERIFY");
  await page.getByTestId("login-name").fill("Ravi");
  await page.getByTestId("login-enter").click();
  await expect(page.getByTestId("workspace")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("curtain")).toHaveCount(0);
  await context.close();
});
