import { describe, expect, it } from "vitest";
import { htmlProblems, loadHtmlValidator } from "./htmlCheck";

const page = (body: string) => `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Test</title></head>
<body>
${body}
</body>
</html>
`;

describe("HTML checking", () => {
  it("accepts a correct page, implicitly closed list items included", async () => {
    const validate = await loadHtmlValidator();
    expect(await validate(page('  <h1>Hello</h1>\n  <ul><li>one<li>two</ul>\n  <p>Text <b>bold</b><br>\n  <img src="cat.png" alt="A cat">'))).toEqual([]);
  });

  it("reports the beginner mistakes with their line and column", async () => {
    const validate = await loadHtmlValidator();
    const problems = await validate(page('  <h1>Hello</h2>\n  <div id="a"></div><div id="a"></div>\n  <img src="cat.png">'));
    const summary = problems.map((p) => [p.rule, p.severity, p.line, p.column]);
    expect(summary).toContainEqual(["close-order", "error", 5, 4]); // <h1> not closed
    expect(summary).toContainEqual(["close-order", "error", 5, 13]); // stray </h2>
    expect(summary).toContainEqual(["no-dup-id", "error", 6, 30]);
    expect(summary).toContainEqual(["wcag/h37", "warning", 7, 4]); // img without alt
  });

  it("drops the follow-on reports of one unclosed tag", () => {
    const problems = htmlProblems([
      { ruleId: "close-order", severity: 2, message: "Unclosed element '<b>'", line: 3, column: 5, size: 1 },
      { ruleId: "element-permitted-content", severity: 2, message: "<div> element is not permitted as content under <b>", line: 4, column: 3, size: 3 },
      { ruleId: "element-permitted-content", severity: 2, message: "<ul> ...", line: 2, column: 3, size: 2 },
    ]);
    expect(problems.map((p) => p.line)).toEqual([2, 3]);
  });
});
