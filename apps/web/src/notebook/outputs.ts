/** Small pure helpers of the notebook's outputs, files and fixes (tested in outputs.test.ts). */
import DOMPurify from "dompurify";

/** Largest file the browser kernel takes (it lives in the tab's memory). */
export const MAX_UPLOAD = 50 * 1024 * 1024;

/** Python that opens an uploaded file, for "Use in a cell". */
export function snippetFor(name: string): string {
  const quoted = JSON.stringify(name);
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "csv" || ext === "tsv") {
    return `import pandas as pd\n\ndf = pd.read_csv(${quoted}${ext === "tsv" ? ', sep="\\t"' : ""})\ndf.head()`;
  }
  if (ext === "json") return `import json\n\nwith open(${quoted}) as f:\n    data = json.load(f)\ndata`;
  if (["png", "jpg", "jpeg", "gif", "bmp", "webp"].includes(ext)) return `from PIL import Image\n\nimage = Image.open(${quoted})\nimage`;
  if (["txt", "md", "py", "log", "html", "xml", "yaml", "yml", "ini", "cfg"].includes(ext)) {
    return `with open(${quoted}) as f:\n    text = f.read()\nprint(text[:1000])`;
  }
  return `with open(${quoted}, "rb") as f:\n    data = f.read()\nlen(data)`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** HTML from a cell (a pandas table, a display(HTML(...))), without scripts, styles, forms or event handlers. */
export function safeHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["style", "form", "input", "button", "textarea", "select", "iframe", "object", "embed"],
    FORBID_ATTR: ["style"],
  });
}

/** Lines of `patched` that are new or changed compared with `base` (a plain LCS of lines). */
export function changedLines(base: string, patched: string): Set<number> {
  const a = base.split("\n");
  const b = patched.split("\n");
  const n = a.length;
  const m = b.length;
  if (n * m > 250_000) return new Set(b.map((_, i) => i));
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const changed = new Set<number>();
  let i = 0;
  let j = 0;
  while (j < m) {
    if (i < n && a[i] === b[j]) {
      i++;
      j++;
    } else if (i < n && dp[i + 1][j] >= dp[i][j + 1]) i++;
    else changed.add(j++);
  }
  return changed;
}
