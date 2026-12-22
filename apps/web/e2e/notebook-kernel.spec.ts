import type { Page } from "@playwright/test";
import { expect, openApp, skipWelcome, test } from "./helpers";

// The notebook's browser kernel: Python (Pyodide) in a Web Worker, so cells
// keep their variables like in Jupyter. Pyodide comes from its CDN, or from
// VITE_PYODIDE_URL when the web app was built or started with it; the tests
// are skipped when that address cannot be reached (an offline machine).
const PYODIDE = (process.env.VITE_PYODIDE_URL ?? "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/").replace(/\/?$/, "/");

async function reachable(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(8000) });
    return response.ok;
  } catch {
    return false;
  }
}

/** Add a code cell at the end with this code (typed as one paste). */
async function addCell(page: Page, code: string) {
  const cells = page.getByTestId("nb-cell");
  const before = await cells.count();
  await page.getByTestId("nb-add-code-end").click();
  await expect(cells).toHaveCount(before + 1);
  const cell = cells.nth(before);
  await expect(cell.locator(".monaco-editor.focused")).toBeVisible();
  await page.keyboard.insertText(code);
  return cell;
}

async function run(page: Page, cell: ReturnType<Page["getByTestId"]>) {
  await cell.getByTestId("nb-run-cell").click();
  await expect(page.getByTestId("notebook")).toHaveAttribute("data-running", "false", { timeout: 60_000 });
}

test.beforeEach(async ({ page }) => {
  test.skip(!(await reachable(`${PYODIDE}pyodide.mjs`)), `Pyodide is not reachable at ${PYODIDE}`);
  await page.addInitScript(() => localStorage.setItem("k.nb.kernel", JSON.stringify("browser")));
  await skipWelcome(page);
  await openApp(page);
  await page.getByTestId("rail-notebook").click();
  await expect(page.getByTestId("notebook")).toBeVisible();
  await expect(page.getByTestId("nb-kernel-status")).toHaveAttribute("data-state", "ready", { timeout: 120_000 });
});

test("cells run one at a time and keep their variables; the Variables tab lists them", async ({ page }) => {
  const cells = page.getByTestId("nb-cell");
  await run(page, cells.nth(1));
  await expect(cells.nth(1).getByTestId("nb-stdout")).toHaveText("Total: 400");
  await expect(cells.nth(1).getByTestId("nb-prompt")).toHaveText("[1]");
  const grow = await addCell(page, "marks.append(100)\nlen(marks)");
  await run(page, grow);
  await expect(grow.getByTestId("nb-result")).toContainText("6");
  // Running it again changes the same list: the kernel kept it.
  await run(page, grow);
  await expect(grow.getByTestId("nb-result")).toContainText("7");
  await expect(grow.getByTestId("nb-prompt")).toHaveText("[3]");
  await page.getByTestId("nb-tab-variables").click();
  await expect(page.locator('[data-testid="nb-variable"][data-name="marks"]')).toContainText("7 items");
});

test("input(), errors with Python's suggestion, and sanitized HTML output", async ({ page }) => {
  await page.getByTestId("nb-stdin").fill("Asha");
  const hello = await addCell(page, 'name = input("Name? ")\nprint("Hi", name)');
  await run(page, hello);
  await expect(hello.getByTestId("nb-stdout")).toContainText("Hi Asha");

  const typo = await addCell(page, "score = 5\nprint(scor + 1)");
  await run(page, typo);
  await expect(typo.getByTestId("nb-error-summary")).toContainText("NameError: name 'scor' is not defined. Did you mean: 'score'?");
  await expect(typo.getByTestId("nb-error-summary")).toContainText("line 2");
  await expect(typo.getByTestId("nb-note-quick")).toContainText("Name not defined");

  const table = await addCell(page, 'T = type("T", (), {"_repr_html_": lambda self: "<table><tr><td>42</td></tr></table><script>window.__ran = 1</script>"})\nT()');
  await run(page, table);
  const rich = table.getByTestId("nb-result-rich");
  await expect(rich).toHaveAttribute("data-mime", "text/html");
  await expect(rich.locator("td")).toHaveText("42");
  expect(await rich.innerHTML()).not.toContain("script");
  expect(await page.evaluate(() => (window as unknown as { __ran?: number }).__ran)).toBeUndefined();
});

test("files: upload, read in a cell, written files listed and downloaded", async ({ page }) => {
  await page.getByTestId("nb-tab-files").click();
  await page.getByTestId("nb-file-input").setInputFiles({ name: "data.csv", mimeType: "text/csv", buffer: Buffer.from("name,score\nAsha,90\nRavi,75\n") });
  await expect(page.locator('[data-testid="nb-file"][data-name="data.csv"]')).toBeVisible();
  const cell = await addCell(page, 'import csv\nrows = list(csv.DictReader(open("data.csv")))\nopen("count.txt", "w").write(str(len(rows)))\nrows[1]["name"]');
  await run(page, cell);
  await expect(cell.getByTestId("nb-result")).toContainText("'Ravi'");
  const written = page.locator('[data-testid="nb-file"][data-name="count.txt"]');
  await expect(written).toBeVisible();
  const download = page.waitForEvent("download");
  await written.getByTestId("nb-file-download").click();
  expect((await download).suggestedFilename()).toBe("count.txt");
});

test("the kernel runs at an opaque origin, away from KAIRO's storage and API", async ({ page }) => {
  const cell = await addCell(page, "import js\nstr(js.location.origin)");
  await run(page, cell);
  await expect(cell.getByTestId("nb-result")).toContainText("'null'");
  // The app's offline copy (Cache Storage) is out of reach: reading it fails with
  // the browser's SecurityError (Pyodide wraps it in a JsException, whose text names it).
  const storage = await addCell(page, "seen = []\ntry: seen.append(str(js.caches.keys()))\nexcept Exception as error: seen.append(f'{type(error).__name__}: {error}'[:160])\nseen");
  await run(page, storage);
  await expect(storage.getByTestId("nb-result")).toContainText("SecurityError");
});

test("Stop ends a runaway cell by restarting the kernel; Restart clears the variables", async ({ page }) => {
  const busy = await addCell(page, "x = 1\nwhile True:\n    x += 1");
  await busy.getByTestId("nb-run-cell").click();
  await expect(page.getByTestId("nb-interrupt")).toBeVisible();
  await page.getByTestId("nb-interrupt").click();
  await expect(busy.getByTestId("nb-error-summary")).toContainText("Interrupted");
  await expect(page.getByTestId("nb-kernel-status")).toHaveAttribute("data-state", "ready", { timeout: 120_000 });
  const gone = await addCell(page, "x");
  await run(page, gone);
  await expect(gone.getByTestId("nb-error-summary")).toContainText("NameError");
  await page.getByTestId("nb-kernel-restart").click();
  await expect(page.getByTestId("nb-kernel-status")).toHaveAttribute("data-state", "ready", { timeout: 120_000 });
  await page.getByTestId("nb-tab-variables").click();
  await expect(page.getByTestId("nb-variable")).toHaveCount(0);
});

test("Saarthi proposes a fix for a cell, applies it on request and the re-run shows it worked", async ({ page, request }) => {
  const status = await (await request.get("/api/v1/assistant/status")).json();
  test.skip(status.model !== "mock-saarthi", "needs the mock AI provider (scripts/mock_llm.py)");
  const cell = await addCell(page, "score = 5\nprint(scor + 1)");
  await run(page, cell);
  await cell.getByTestId("nb-fix-suggest").click();
  const fix = cell.getByTestId("nb-fix");
  await expect(fix).toHaveAttribute("data-state", "ready");
  await expect(fix.locator('[data-changed="true"]')).toHaveText("+print(score + 1)");
  // Nothing changed before Apply.
  await expect(cell.locator(".view-lines")).toContainText("print(scor + 1)");
  await fix.getByTestId("nb-fix-apply").click();
  await expect(cell.getByTestId("nb-fix-verdict")).toBeVisible();
  await expect(cell.getByTestId("nb-stdout")).toHaveText("6");
  await expect(cell.getByTestId("nb-error")).toHaveCount(0);
});
