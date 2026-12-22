import { chooseLanguage, expect, openApp, setEditorText, skipWelcome, test } from "./helpers";

// Saarthi fixes problems the editor found before any run: the HTML and CSS
// checkers (the browser languages never run in the sandbox) and the other
// languages' live checks. Needs the canned test provider (scripts/mock_llm.py).
test.beforeEach(async ({ page, request }) => {
  const status = await (await request.get("/api/v1/assistant/status")).json();
  test.skip(status.model !== "mock-saarthi", "needs the mock AI provider (scripts/mock_llm.py)");
  await skipWelcome(page);
  await openApp(page);
});

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <title>Demo</title>
</head>
<body>
  <h1>Hello</h2>
  <p>Welcome.</p>
</body>
</html>
`;

test("HTML: the checker's problem gets a Saarthi fix, applied on request and checked by the editor", async ({ page }) => {
  await chooseLanguage(page, "html", "HTML");
  await setEditorText(page, PAGE);
  // The row in the Problems panel (the one with Saarthi's Fix button).
  const problem = page.locator("li", { hasText: "Stray end tag '</h2>'", has: page.getByTestId("live-saarthi-fix") });
  await expect(problem).toContainText("HTML checker");
  await problem.getByTestId("live-saarthi-fix").click();
  const card = page.getByTestId("saarthi-fix-card");
  await expect(card.getByTestId("patch-diff")).toContainText("<h1>Hello</h1>");
  await expect(card.getByTestId("fix-basis")).toBeVisible();
  // Nothing changed before Apply.
  await expect(page.locator(".monaco-editor").first()).toContainText("<h1>Hello</h2>");
  await card.getByTestId("apply-only").click();
  await expect(page.locator(".monaco-editor").first()).toContainText("<h1>Hello</h1>");
  await expect(card.getByTestId("fix-verdict")).toContainText("Checked by the editor");
  await expect(page.locator("li", { hasText: "Stray end tag" })).toHaveCount(0);
});

test("CSS: a missing ';' the checker found is fixed on the line before it", async ({ page }) => {
  await chooseLanguage(page, "css", "CSS");
  await setEditorText(page, "body {\n  color: red;\n  margin: 10px\n  padding: 4px;\n}\n");
  const problem = page.locator("li", { hasText: "semi-colon expected", has: page.getByTestId("live-saarthi-fix") });
  await expect(problem).toContainText("CSS checker");
  await problem.getByTestId("live-saarthi-fix").click();
  const card = page.getByTestId("saarthi-fix-card");
  await expect(card.getByTestId("patch-diff")).toContainText("margin: 10px;");
  await card.getByTestId("apply-only").click();
  await expect(card.getByTestId("fix-verdict")).toContainText("Checked by the editor");
  await expect(page.locator("li", { hasText: "semi-colon expected" })).toHaveCount(0);
});
