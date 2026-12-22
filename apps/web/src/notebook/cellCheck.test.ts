// The notebook's live check and IPython magics: "%pip install x" is not
// Python, so it must not come back as `"pip" is not defined`.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { Language, Parser } from "web-tree-sitter";
import { analyzeInsights, type InsightCursor, type TipNode } from "../live/insights";
import { maskMagics } from "./cellCheck";

const require = createRequire(import.meta.url);
let parser: Parser;

beforeAll(async () => {
  await Parser.init();
  parser = new Parser();
  parser.setLanguage(await Language.load(readFileSync(require.resolve("tree-sitter-python/tree-sitter-python.wasm"))));
});

const undefinedNames = (source: string) => {
  const tree = parser.parse(source)!;
  try {
    const found = analyzeInsights(tree.walk() as unknown as InsightCursor, source, "python", { tips: tree.rootNode as unknown as TipNode });
    return found.typos.map((t) => t.message.match(/"([^"]+)" is not defined/)?.[1]);
  } finally {
    tree.delete();
  }
};

describe("magics in notebook cells", () => {
  it("become pass on the same line, like the kernel reads them", () => {
    expect(maskMagics("%pip install cowsay\nimport cowsay")).toBe("pass\nimport cowsay");
    expect(maskMagics("!pip install pandas numpy\nx = 1")).toBe("pass\nx = 1");
    expect(maskMagics("if True:\n    %matplotlib inline\n")).toBe("if True:\n    pass\n");
    // Python with % and ! elsewhere is left alone.
    const python = 'print("50%!")\nx = 7 % 3\nif x != 1:\n    pass';
    expect(maskMagics(python)).toBe(python);
    // An indented %time is not a magic for the kernel either: Python reports it.
    expect(maskMagics("for i in range(3):\n    %time f()")).toBe("for i in range(3):\n    %time f()");
  });

  it("no longer report pip as an undefined name", () => {
    const cell = "%pip install cowsay\nimport cowsay\nprint(cowsay.get_output_string('cow', 'hi'))\n";
    expect(undefinedNames(cell)).toContain("pip");
    expect(undefinedNames(maskMagics(cell))).toEqual([]);
  });

  it("still report real typos around them", () => {
    const cell = "!pip install cowsay\nscore = 5\nprint(scor + 1)\n";
    expect(undefinedNames(maskMagics(cell))).toEqual(["scor"]);
  });
});
