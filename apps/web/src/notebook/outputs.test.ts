// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { changedLines, formatBytes, safeHtml, snippetFor } from "./outputs";

describe("notebook outputs", () => {
  it("keeps tables and drops scripts, handlers, styles and forms from HTML outputs", () => {
    const html = safeHtml(
      '<style>body{display:none}</style><table class="dataframe"><tr><th>a</th></tr><tr><td style="position:fixed">1</td></tr></table>' +
        '<script>alert(1)</script><img src="x" onerror="alert(2)"><form action="https://example.com"><input name="p"></form><a href="javascript:alert(3)">x</a>',
    );
    expect(html).toContain('<table class="dataframe">');
    expect(html).toContain("<td>1</td>");
    for (const bad of ["<script", "onerror", "<style", "<form", "<input", "position:fixed", "javascript:"]) expect(html).not.toContain(bad);
  });

  it("writes Python that opens an uploaded file by its kind", () => {
    expect(snippetFor("marks.csv")).toBe('import pandas as pd\n\ndf = pd.read_csv("marks.csv")\ndf.head()');
    expect(snippetFor("data.tsv")).toContain('sep="\\t"');
    expect(snippetFor("config.json")).toContain("json.load(f)");
    expect(snippetFor("photo.PNG")).toContain('Image.open("photo.PNG")');
    expect(snippetFor("notes.txt")).toContain("print(text[:1000])");
    expect(snippetFor("blob.bin")).toContain('open("blob.bin", "rb")');
    // A quote in the name stays inside the string literal.
    expect(snippetFor('my "file".txt')).toContain('open("my \\"file\\".txt")');
  });

  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(50 * 1024)).toBe("50 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
  });

  it("marks the lines a fix adds or changes", () => {
    expect([...changedLines("a = 1\nprint(b)\nend", "a = 1\nprint(a)\nend")]).toEqual([1]);
    expect([...changedLines("x\ny", "x\nnew\ny")]).toEqual([1]);
    expect([...changedLines("x\ny\nz", "x\nz")]).toEqual([]);
    expect([...changedLines("", "first")]).toEqual([0]);
  });
});
