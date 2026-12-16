import { expect, openApp, runExample, setEditorText, skipWelcome, test } from "./helpers";

// The simple view is what a new student sees first (ui/mode.ts); "All tools"
// brings back the full workspace. The other specs run with "All tools".
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // A new student starts in the simple view (once per tab, so a reload keeps their choice).
    if (!sessionStorage.getItem("e2e.simple")) {
      localStorage.setItem("k.mode", JSON.stringify("simple"));
      sessionStorage.setItem("e2e.simple", "1");
    }
  });
  await skipWelcome(page);
});

test("a beginner sees the editor, Run, the output and Saarthi, and every feature stays one click away", async ({ page }) => {
  await openApp(page);
  await expect(page.getByTestId("workspace")).toHaveAttribute("data-ui", "simple");
  await expect(page.getByTestId("run-button")).toBeVisible();
  await expect(page.getByTestId("saarthi-first-steps")).toBeVisible();
  // Nothing is removed: the rail (explorer, extensions, notebook), the layout buttons and Saarthi's loop stay.
  await expect(page.getByTestId("activity-rail")).toBeVisible();
  await expect(page.getByTestId("toggle-explorer")).toBeVisible();
  await expect(page.getByTestId("saarthi-loop")).toBeVisible();
  // Fewer buttons: the side panel starts closed and the build chip waits in "All tools".
  await expect(page.getByTestId("explorer")).toHaveCount(0);
  await expect(page.getByTestId("build-status")).toBeHidden();
  // One click on the rail opens the explorer.
  await page.getByTestId("activity-rail").getByRole("button", { name: /Explorer/ }).click();
  await expect(page.getByTestId("explorer")).toBeVisible();

  const toggle = page.getByTestId("ui-mode-toggle");
  await expect(toggle).toContainText("All tools");
  await toggle.click();
  await expect(page.getByTestId("workspace")).toHaveAttribute("data-ui", "full");
  await expect(page.getByTestId("build-status")).toBeVisible();
  await expect(toggle).toContainText("Simple view");
  // The choice is remembered.
  await page.reload();
  await expect(page.getByTestId("workspace")).toHaveAttribute("data-ui", "full");
});

test("in the simple view a compile error still offers Explain and Fix", async ({ page, request }) => {
  const status = await (await request.get("/api/v1/assistant/status")).json();
  test.skip(!status.enabled, "needs Saarthi switched on");
  await openApp(page);
  await runExample(page, "missing-semicolon");
  const card = page.locator('[data-code="C_MISSING_SEMICOLON"]');
  await expect(card.getByTestId("explain-button")).toBeVisible({ timeout: 30_000 });
  await expect(card.getByTestId("fix-button")).toBeVisible();
});

test("a running program can be stopped", async ({ page }) => {
  await openApp(page);
  await setEditorText(page, "int main(void) {\n    for (;;) {}\n}\n");
  await page.getByTestId("run-button").click();
  const stop = page.getByTestId("stop-button");
  await expect(stop).toBeVisible();
  const cancelled = page.waitForResponse((r) => r.url().includes("/cancel") && r.request().method() === "POST");
  await stop.click();
  const response = await cancelled;
  expect(response.status()).toBe(200);
  expect((await response.json()).state).toBe("CANCELLED");
  await expect(stop).toBeHidden();
  await expect(page.getByTestId("run-button")).toBeEnabled();
});

test("a guest can delete their guest account, and nothing of it stays in the browser", async ({ page }) => {
  await openApp(page);
  await page.getByTestId("tab-tests").click();
  await page.getByTestId("tests-add").click(); // some saved guest data
  await page.getByTestId("profile-chip").click();
  await expect(page.getByTestId("profile-card")).toBeVisible();
  await page.getByTestId("delete-account-open").click();
  await expect(page.getByTestId("delete-account")).toContainText("Delete this guest account?");
  const confirm = page.getByTestId("delete-account-confirm");
  await expect(confirm).toBeDisabled();
  await page.getByTestId("delete-account-word").fill("DELETE");
  await confirm.click();
  await expect(page.getByTestId("login-page")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("guest-e2e") || k === "cd.profile" || k === "cd.drafts"));
  expect(left).toEqual([]);
});
