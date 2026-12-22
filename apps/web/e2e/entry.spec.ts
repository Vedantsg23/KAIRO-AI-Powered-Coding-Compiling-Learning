import { enterAsGuest, expect, test } from "./helpers";

// The entry page's chapters: the background scene follows the chapter in the
// middle of the screen while the page keeps the chosen theme; the top bar's
// links scroll there; Saarthi says hello big and welcomes a new guest; every
// "Start coding" button leads to the session card; the questions open one at a time.

test("the page keeps its theme in every chapter, each chapter has its own background, and the links scroll there", async ({ page }) => {
  await page.goto("/");
  const entry = page.getByTestId("login-page");
  await expect(entry).toHaveAttribute("data-chapter", "hero");
  const tone = (await entry.getAttribute("data-tone"))!;
  // Nothing on the page cross-fades its colours while scrolling (it used to, and stuttered).
  expect(await entry.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");

  await page.getByTestId("nav-sandbox").click();
  await expect(entry).toHaveAttribute("data-chapter", "pipeline");
  await expect(entry).toHaveAttribute("data-tone", tone);
  await expect(page.getByTestId("scene-canvas")).toHaveAttribute("data-scene", "grid");
  const background = await entry.evaluate((el) => getComputedStyle(el).getPropertyValue("--cd-canvas").trim());
  expect(background).not.toBe("");

  await page.getByTestId("nav-analyzer").click();
  await expect(entry).toHaveAttribute("data-chapter", "try");
  await expect(entry).toHaveAttribute("data-tone", tone);
  await expect(page.getByTestId("scene-canvas")).toHaveAttribute("data-scene", "waves");

  await page.getByTestId("nav-languages").click();
  await expect(entry).toHaveAttribute("data-chapter", "languages");
  await expect(entry).toHaveAttribute("data-tone", tone);
  await expect(page.getByTestId("scene-canvas")).toHaveAttribute("data-scene", "stars");

  await entry.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await expect(entry).toHaveAttribute("data-chapter", "demo");
  await expect(page.getByTestId("scene-canvas")).toHaveAttribute("data-scene", "orbits");
});

test("Saarthi jumps out big to say hello, goes back, and welcomes a new guest", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("nav-saarthi").click();
  await expect(page.getByTestId("saarthi-hello")).toBeVisible();
  await expect(page.getByTestId("saarthi-hello-title")).toHaveText("Hii! I'm Saarthi");
  await expect(page.getByTestId("saarthi-hello")).toHaveCount(0, { timeout: 10_000 });

  // Clicking Saarthi on the stage does it too.
  await page.getByTestId("hero-saarthi").click();
  await expect(page.getByTestId("saarthi-hello-title")).toHaveText("Hii! I'm Saarthi");
  await page.keyboard.press("Escape"); // any key sends Saarthi back early
  await expect(page.getByTestId("saarthi-hello")).toHaveCount(0, { timeout: 5_000 });

  await enterAsGuest(page, "Asha");
  await expect(page.getByTestId("saarthi-hello-title")).toHaveText("Welcome, Asha!", { timeout: 5_000 });
});

test("every Start coding button leads to the session card with the name field ready; the questions open one at a time", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("hero-start").click();
  await expect(page.getByTestId("login-name")).toBeFocused();

  // The questions: the first answer is open; opening another closes it.
  const first = page.getByRole("button", { name: "Do I need to sign up or install anything?" });
  const second = page.getByRole("button", { name: "Where does my code run?" });
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await second.click();
  await expect(second).toHaveAttribute("aria-expanded", "true");
  await expect(first).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText("Never inside the API.")).toBeVisible();

  // From the end of the page too.
  await page.getByTestId("cta-start").click();
  await expect(page.getByTestId("login-name")).toBeFocused();
  await page.getByTestId("login-name").press("Enter");
  await expect(page.getByRole("alert")).toContainText("Tell Saarthi your name");
});
