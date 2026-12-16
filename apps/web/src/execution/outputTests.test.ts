import { afterEach, describe, expect, it } from "vitest";
import type { Execution } from "../api/types";
import { describeDifference, exportTests, firstDifference, judge, loadTests, MAX_TESTS, newTest, normalizeOutput, parseTestsFile, saveTests, summarize, testsKey } from "./outputTests";

function run(state: Execution["state"], stdout: string, exitCode = 0): Execution {
  return {
    id: "e1",
    languageId: "c",
    state,
    terminal: true,
    summary: "",
    sourceHash: "h",
    sourceBytes: 10,
    createdAt: "2026-12-16T00:00:00Z",
    steps: [
      {
        name: "run",
        kind: "run",
        status: state === "COMPILE_ERROR" ? "SKIPPED" : "SUCCEEDED",
        stdout,
        stderr: "",
        exitCode,
      },
    ],
    diagnostics: [],
  } as unknown as Execution;
}

describe("comparing outputs", () => {
  it("ignores line endings, spaces at line ends and blank lines at the end", () => {
    expect(normalizeOutput("5  \r\n6\t\n\n\n")).toEqual(["5", "6"]);
    expect(firstDifference("Total: 400\nAverage: 80.0\n", "Total: 400   \r\nAverage: 80.0")).toBeNull();
  });

  it("keeps case and inner spaces, and points at the first different line", () => {
    expect(firstDifference("a\nHello World", "a\nhello world")).toEqual({ line: 2, expected: "Hello World", actual: "hello world" });
    expect(firstDifference("1 2", "1  2")).toEqual({ line: 1, expected: "1 2", actual: "1  2" });
  });

  it("reports missing and extra lines in words a beginner can act on", () => {
    const missing = firstDifference("1\n2\n3", "1\n2")!;
    expect(missing).toEqual({ line: 3, expected: "3", actual: null });
    expect(describeDifference(missing)).toContain("Line 3 is missing");
    const extra = firstDifference("1", "1\nDebug")!;
    expect(describeDifference(extra)).toContain('Line 2 is extra: your program also printed "Debug"');
    expect(describeDifference({ line: 1, expected: "9", actual: "8" })).toBe('Line 1: expected "9", but your program printed "8".');
  });
});

describe("judging a run", () => {
  it("passes or fails a finished run on its output", () => {
    expect(judge(run("SUCCEEDED", "5\n"), "5").status).toBe("passed");
    const failed = judge(run("SUCCEEDED", "8\n"), "9");
    expect(failed.status).toBe("failed");
    expect(failed.status === "failed" && failed.difference.line).toBe(1);
  });

  it("never calls a run that did not finish a wrong answer", () => {
    expect(judge(run("COMPILE_ERROR", ""), "5")).toMatchObject({ status: "error", message: expect.stringContaining("did not compile") });
    expect(judge(run("RUNTIME_ERROR", "", 139), "5")).toMatchObject({ status: "error", message: expect.stringContaining("exit code 139") });
    expect(judge(run("TIMEOUT", ""), "5")).toMatchObject({ status: "error", message: expect.stringContaining("time limit") });
    expect(judge(run("CANCELLED", ""), "5").status).toBe("skipped");
  });

  it("counts results only for tests that still exist", () => {
    const tests = [newTest([]), newTest([])];
    const results = { [tests[0].id]: { status: "passed" as const, actual: "" }, gone: { status: "passed" as const, actual: "" } };
    expect(summarize(tests, results)).toEqual({ total: 2, passed: 1, failed: 0, errors: 0 });
  });
});

describe("keeping tests in this browser", () => {
  const original = (globalThis as { localStorage?: unknown }).localStorage;
  afterEach(() => {
    (globalThis as { localStorage?: unknown }).localStorage = original;
  });

  function fakeStorage() {
    const data = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    return data;
  }

  it("saves per profile and language, and drops broken entries", () => {
    const data = fakeStorage();
    const a = newTest([], "2 3", "5");
    expect(a.name).toBe("Test 1");
    saveTests("p1", "c", [a]);
    expect(loadTests("p1", "c")).toEqual([a]);
    expect(loadTests("p1", "python")).toEqual([]);
    expect(loadTests("p2", "c")).toEqual([]);
    data.set(testsKey("p1"), JSON.stringify({ c: [a, { id: 5 }, null] }));
    expect(loadTests("p1", "c")).toEqual([a]);
    saveTests("p1", "c", []);
    expect(JSON.parse(data.get(testsKey("p1"))!)).toEqual({});
  });

  it("keeps at most MAX_TESTS and names new tests without clashes", () => {
    fakeStorage();
    let list = [newTest([])];
    list = [...list, newTest(list)];
    expect(list.map((t) => t.name)).toEqual(["Test 1", "Test 2"]);
    const many = Array.from({ length: MAX_TESTS + 3 }, () => newTest([]));
    saveTests("p1", "c", many);
    expect(loadTests("p1", "c")).toHaveLength(MAX_TESTS);
  });

  it("works when storage is unavailable", () => {
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadTests("p1", "c")).toEqual([]);
    expect(saveTests("p1", "c", [newTest([])])).toBe(false);
  });
});

describe("sharing tests as a file", () => {
  it("round-trips names, inputs and expected outputs, without ids", () => {
    const tests = [newTest([], "2 3", "5"), { ...newTest([], "4 4", "8"), name: "Doubles" }];
    const text = exportTests("c", tests);
    expect(text).not.toContain(tests[0].id);
    expect(parseTestsFile(text)).toEqual({
      languageId: "c",
      tests: [
        { name: "Test 1", input: "2 3", expected: "5" },
        { name: "Doubles", input: "4 4", expected: "8" },
      ],
    });
  });

  it("explains files that are not tests files", () => {
    expect(parseTestsFile("hello")).toEqual({ error: "This is not a KAIRO tests file (it is not JSON)." });
    expect(parseTestsFile('{"tests": []}')).toEqual({ error: "This is not a KAIRO tests file." });
    expect(parseTestsFile('{"kairo": "tests", "tests": [{"name": 1}]}')).toEqual({ error: "The file has no tests in it." });
  });

  it("keeps only well-formed tests, at most MAX_TESTS, with names filled in", () => {
    const many = Array.from({ length: MAX_TESTS + 4 }, (_, i) => ({ input: `${i}`, expected: `${i}` }));
    const parsed = parseTestsFile(JSON.stringify({ kairo: "tests", tests: [null, { input: 5 }, ...many] }));
    expect("error" in parsed).toBe(false);
    if (!("error" in parsed)) {
      expect(parsed.tests).toHaveLength(MAX_TESTS);
      expect(parsed.tests[0]).toEqual({ name: "Test 1", input: "0", expected: "0" });
      expect(parsed.languageId).toBeNull();
    }
  });
});
