import { expect, openApp, runExample, setEditorText, skipWelcome, test } from "./helpers";

// Expected-output tests (the Tests tab): each test is a real run in the sandbox
// with the test's input, compared with the output the student expects.
const ADD = '#include <stdio.h>\n\nint main(void) {\n    int a, b;\n    if (scanf("%d %d", &a, &b) != 2) return 1;\n    printf("%d\\n", a + b);\n    return 0;\n}\n';

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await openApp(page);
});

test("tests show which answers are right, and old results never apply to new code", async ({ page }) => {
  await setEditorText(page, ADD);
  await page.getByTestId("tab-tests").click();
  const tab = page.getByTestId("tests-tab");
  await expect(tab).toContainText("No tests yet");
  await tab.getByTestId("tests-add").click();
  await tab.getByTestId("tests-add").click();
  const rows = tab.getByTestId("test-row");
  await rows.nth(0).getByTestId("test-input").fill("2 3");
  await rows.nth(0).getByTestId("test-expected").fill("5");
  await rows.nth(1).getByTestId("test-input").fill("4 4");
  await rows.nth(1).getByTestId("test-expected").fill("9");

  await tab.getByTestId("tests-run").click();
  await expect(tab.getByTestId("tests-summary")).toContainText("1 of 2 tests passed", { timeout: 60_000 });
  await expect(rows.nth(0)).toHaveAttribute("data-status", "passed");
  await expect(rows.nth(1)).toHaveAttribute("data-status", "failed");
  await expect(rows.nth(1).getByTestId("test-difference")).toContainText('expected "9", but your program printed "8"');
  await expect(page.getByTestId("tests-badge")).toHaveText("1/2");

  // New code: the old results are hidden until the tests run again.
  await setEditorText(page, ADD.replace("a + b", "a + b + 1"));
  await expect(tab.getByTestId("tests-stale")).toBeVisible();
  await expect(rows.nth(0)).toHaveAttribute("data-status", "new");
  await tab.getByTestId("tests-run").click();
  await expect(tab.getByTestId("tests-summary")).toContainText("1 of 2 tests passed", { timeout: 60_000 });
  await expect(rows.nth(0)).toHaveAttribute("data-status", "failed");
  await expect(rows.nth(1)).toHaveAttribute("data-status", "passed");

  // Tests are kept in this browser.
  await page.reload();
  await page.getByTestId("tab-tests").click();
  await expect(page.getByTestId("test-row")).toHaveCount(2);
});

test("code that does not compile is not called a wrong answer", async ({ page }) => {
  await setEditorText(page, ADD.replace("return 0;", "return 0"));
  await page.getByTestId("tab-tests").click();
  const tab = page.getByTestId("tests-tab");
  await tab.getByTestId("tests-add").click();
  await tab.getByTestId("tests-add").click();
  await tab.getByTestId("tests-run").click();
  const rows = tab.getByTestId("test-row");
  await expect(rows.nth(0)).toHaveAttribute("data-status", "error", { timeout: 60_000 });
  await expect(rows.nth(0).getByTestId("test-message")).toContainText("did not compile");
  await expect(rows.nth(1)).toHaveAttribute("data-status", "skipped");
});

test("the last successful run can become a test", async ({ page }) => {
  await setEditorText(page, ADD);
  await page.getByTestId("tab-input").click();
  await page.getByTestId("stdin").fill("20 22");
  await page.getByTestId("run-button").click();
  await expect(page.getByTestId("program-stdout")).toContainText("42", { timeout: 60_000 });
  await page.getByTestId("tab-tests").click();
  await page.getByTestId("tests-from-run").click();
  const row = page.getByTestId("test-row").first();
  await expect(row.getByTestId("test-input")).toHaveValue("20 22");
  await expect(row.getByTestId("test-expected")).toHaveValue("42\n");
  await page.getByTestId("tests-run").click();
  await expect(row).toHaveAttribute("data-status", "passed", { timeout: 60_000 });
});

test("after a verified fix, the tests say whether it is also correct", async ({ page, request }) => {
  const status = await (await request.get("/api/v1/assistant/status")).json();
  test.skip(status.model !== "mock-saarthi", "needs the mock AI provider (scripts/mock_llm.py)");
  await runExample(page, "missing-semicolon");
  await page.getByTestId("tab-tests").click();
  await page.getByTestId("tests-add").click();
  await page.getByTestId("test-row").first().getByTestId("test-expected").fill("I have 5 apples");

  await page.locator('[data-code="C_MISSING_SEMICOLON"]').getByTestId("fix-button").click();
  await page.getByTestId("apply-and-verify").click();
  await expect(page.getByTestId("fix-verdict")).toContainText("Verified by a real run", { timeout: 30_000 });
  await expect(page.getByTestId("fix-tests")).toContainText("Correct too", { timeout: 60_000 });
});

test("a teacher's tests travel as a file: save, then open in another browser", async ({ page, browser }) => {
  await setEditorText(page, ADD);
  await page.getByTestId("tab-tests").click();
  await page.getByTestId("tests-add").click();
  const row = page.getByTestId("test-row").first();
  await row.getByTestId("test-input").fill("2 3");
  await row.getByTestId("test-expected").fill("5");
  const download = page.waitForEvent("download");
  await page.getByTestId("tests-save-file").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("kairo-tests-c.json");
  const path = await file.path();

  // A student's browser: no tests yet, then the teacher's file.
  const student = await browser.newContext();
  const other = await student.newPage();
  await skipWelcome(other);
  await openApp(other);
  await setEditorText(other, ADD);
  await other.getByTestId("tab-tests").click();
  await expect(other.getByTestId("test-row")).toHaveCount(0);
  await other.getByTestId("tests-file-input").setInputFiles(path);
  await expect(other.getByTestId("tests-file-note")).toContainText("Added 1 test from");
  await expect(other.getByTestId("test-row").first().getByTestId("test-expected")).toHaveValue("5");
  await other.getByTestId("tests-run").click();
  await expect(other.getByTestId("test-row").first()).toHaveAttribute("data-status", "passed", { timeout: 60_000 });

  await other.getByTestId("tests-file-input").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(other.getByTestId("tests-file-note")).toContainText("not a KAIRO tests file");
  await student.close();
});
