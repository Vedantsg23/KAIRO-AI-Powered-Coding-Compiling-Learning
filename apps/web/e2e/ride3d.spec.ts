import type { Page } from "@playwright/test";
import { expect, test } from "./helpers";

// The KAIRO coaster in 3D, right after the entry page's hero: scrolling
// through its section rides the cart from CODE to VERIFY, a caption names
// each stop, the stop buttons and "Skip the ride" scroll, and with motion
// off there is no ride at all. WebGL draws it where the browser has it
// (headless Chromium does); without WebGL the captions work just the same.

/** Scroll the entry page to progress `t` (0..1) through the ride's section. */
async function rideTo(page: Page, t: number) {
  await page.getByTestId("login-page").evaluate((el, t) => {
    const ride = document.querySelector<HTMLElement>('[data-testid="ride3d"]')!;
    const top = ride.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    el.scrollTo(0, top + t * (ride.offsetHeight - el.clientHeight));
  }, t);
}

test("scrolling rides the coaster from CODE to VERIFY, one caption per stop", async ({ page }) => {
  await page.goto("/");
  const ride = page.getByTestId("ride3d");
  await rideTo(page, 0);
  await expect(ride).toHaveAttribute("data-stage", "BOARDING");
  await expect(page.getByTestId("ride3d-saarthi")).toHaveAttribute("data-mood", "wave");
  // three.js loads when the ride comes near, then draws it (or the page carries on without WebGL).
  await expect(ride).toHaveAttribute("data-state", /^(ready|fallback)$/, { timeout: 30_000 });
  if ((await ride.getAttribute("data-state")) === "ready") {
    // Cheap by design: a handful of draw calls for the whole city.
    expect(Number(await ride.getAttribute("data-draw-calls"))).toBeLessThan(40);
  }

  // Six legs; the cart reaches each stop three quarters into its leg and waits there.
  const stops = ["CODE", "ANALYZE", "DIAGNOSE", "EXPLAIN", "FIX", "COMPILE", "VERIFY"];
  for (let i = 1; i < stops.length; i++) {
    await rideTo(page, (i - 1 + 0.9) / 6);
    await expect(ride).toHaveAttribute("data-stage", stops[i]);
    await expect(page.getByTestId("ride3d-caption")).toContainText(stops[i]);
  }
  await expect(page.getByTestId("ride3d-caption")).toContainText("Verified by a real run");
  // Saarthi rides along and changes face at every stop: happy at VERIFY.
  await expect(page.getByTestId("ride3d-saarthi")).toHaveAttribute("data-mood", "happy");
  await expect(page.getByTestId("ride3d-saarthi")).toContainText("verified");
  await expect(page.getByTestId("ride3d-start")).toBeVisible();

  // A stop's button scrolls back to it.
  await page.getByRole("navigation", { name: "Coaster stops" }).getByTitle("EXPLAIN").click();
  await expect(ride).toHaveAttribute("data-stage", "EXPLAIN");

  // "Skip the ride" goes on to the session card, ready to type a name.
  await page.getByTestId("ride3d-skip").click();
  await expect(page.getByTestId("login-page")).toHaveAttribute("data-chapter", "start");
  await expect(page.getByTestId("login-name")).toBeInViewport();
  await expect(page.getByTestId("login-name")).toBeFocused();
});

test("with motion off there is no ride", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByTestId("login-page")).toBeVisible();
  await expect(page.getByTestId("ride3d")).toHaveCount(0);
  await expect(page.getByTestId("login-name")).toBeAttached();
});
