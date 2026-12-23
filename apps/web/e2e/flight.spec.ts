import type { Page } from "@playwright/test";
import { expect, skipBoot, test } from "./helpers";

// Fly with Saarthi, right after the entry page's hero: scrolling through its
// section flies Saarthi (in its cape) through KAIRO's seven features, a
// caption names each one and Saarthi says what it does; the stop buttons and
// "Skip the flight" scroll; launching the workspace is Saarthi flying across
// the screen; with motion off there is neither. WebGL draws the city where
// the browser has it (headless Chromium does); without WebGL the captions
// and Saarthi work just the same.

/** Scroll the entry page to progress `t` (0..1) through the flight's section. */
async function flyTo(page: Page, t: number) {
  await page.getByTestId("login-page").evaluate((el, t) => {
    const flight = document.querySelector<HTMLElement>('[data-testid="flight"]')!;
    const top = flight.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    el.scrollTo(0, top + t * (flight.offsetHeight - el.clientHeight));
  }, t);
}

test("scrolling flies Saarthi through the seven features, one caption each", async ({ page }) => {
  await page.goto("/");
  const flight = page.getByTestId("flight");
  const saarthi = page.getByTestId("flight-saarthi");
  await flyTo(page, 0);
  await expect(flight).toHaveAttribute("data-stage", "TAKE-OFF");
  await expect(saarthi).toHaveAttribute("data-mood", "wave");
  // Saarthi flies in its own pose, cape and all.
  await expect(saarthi.locator(".a-cape")).toHaveCount(1);
  // three.js loads when the flight comes near, then draws it (or the page carries on without WebGL).
  await expect(flight).toHaveAttribute("data-state", /^(ready|fallback)$/, { timeout: 30_000 });
  if ((await flight.getAttribute("data-state")) === "ready") {
    // Cheap by design: a handful of draw calls for the whole city.
    expect(Number(await flight.getAttribute("data-draw-calls"))).toBeLessThan(30);
  }

  // Six legs; Saarthi reaches each feature three quarters into its leg and hovers there.
  const stops = ["LANGUAGES", "ANALYZER", "DIAGNOSTICS", "SAARTHI", "NOTEBOOK", "SANDBOX", "VERIFIED"];
  for (let i = 1; i < stops.length; i++) {
    await flyTo(page, (i - 1 + 0.9) / 6);
    await expect(flight).toHaveAttribute("data-stage", stops[i]);
    await expect(page.getByTestId("flight-caption")).toContainText(stops[i]);
  }
  await expect(page.getByTestId("flight-caption")).toContainText("Verified by a real run");
  // Saarthi changes face at every feature: happy at the end.
  await expect(saarthi).toHaveAttribute("data-mood", "happy");
  await expect(saarthi).toContainText("real run proves it");
  await expect(page.getByTestId("flight-start")).toBeVisible();

  // A feature's button scrolls back to it.
  await page.getByRole("navigation", { name: "Flight stops" }).getByTitle("SAARTHI").click();
  await expect(flight).toHaveAttribute("data-stage", "SAARTHI");
  await expect(saarthi).toHaveAttribute("data-mood", "explaining");

  // "Skip the flight" goes on to the session card, ready to type a name.
  await page.getByTestId("flight-skip").click();
  await expect(page.getByTestId("login-page")).toHaveAttribute("data-chapter", "start");
  await expect(page.getByTestId("login-name")).toBeInViewport();
  await expect(page.getByTestId("login-name")).toBeFocused();
});

test("launching the workspace: Saarthi flies across the screen", async ({ page }) => {
  type Seen = { text: string; capes: number };
  await page.goto("/");
  await page.getByTestId("login-name").fill("Asha");
  // The launch plays for about a second while the workspace mounts underneath, so on a
  // busy machine a polling check can miss it: record what it shows the moment it is added.
  await page.evaluate(() => {
    new MutationObserver((_, observer) => {
      const el = document.querySelector('[data-testid="curtain"]');
      if (!el) return;
      (window as unknown as { __launch?: Seen }).__launch = { text: el.textContent ?? "", capes: el.querySelectorAll(".a-cape").length };
      observer.disconnect();
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByTestId("login-enter").click();
  await expect(page.getByTestId("workspace")).toBeVisible({ timeout: 30_000 });
  const launch = await page.evaluate(() => (window as unknown as { __launch?: Seen }).__launch);
  expect(launch?.text).toContain("WHOOSH!");
  expect(launch?.capes).toBe(1);
  // It never takes a click, and it is gone once the workspace is open.
  await expect(page.getByTestId("curtain")).toHaveCount(0);
});

test("with motion off there is no flight and no launch", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await skipBoot(page);
  await page.goto("/");
  await expect(page.getByTestId("login-page")).toBeVisible();
  await expect(page.getByTestId("flight")).toHaveCount(0);
  await page.getByTestId("login-name").fill("Ravi");
  await page.getByTestId("login-enter").click();
  await expect(page.getByTestId("workspace")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("curtain")).toHaveCount(0);
  await context.close();
});
