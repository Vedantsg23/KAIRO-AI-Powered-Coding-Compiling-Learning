import type { Execution } from "../api/types";
import { load, save } from "../lib/storage";

/**
 * Expected-output tests ("Tests" tab): a student, or a teacher's handout,
 * gives the input the program reads and the output it should print. KAIRO
 * runs the program once per test, in the same sandbox as Run, and compares
 * what it printed. A Saarthi fix that compiles is "fixed"; one that also
 * passes the tests is "correct".
 *
 * Comparison rules (kept simple and shown in the tab):
 *  - Windows and Unix line endings count as the same.
 *  - Spaces or tabs at the end of a line are ignored.
 *  - Blank lines at the very end are ignored.
 *  - Everything else must match exactly: letters, case, spaces inside a line.
 */

export interface OutputTest {
  id: string;
  name: string;
  /** Text given to the program on standard input. */
  input: string;
  /** What the program should print on standard output. */
  expected: string;
}

/** Where the first difference is, with 1-based line numbers; null on a side means "no such line". */
export interface Difference {
  line: number;
  expected: string | null;
  actual: string | null;
}

export type TestOutcome =
  | { status: "passed"; actual: string }
  | { status: "failed"; actual: string; difference: Difference }
  | { status: "error"; actual: string; message: string }
  | { status: "skipped"; message: string };

export const MAX_TESTS = 10;
/** Per field; the server takes up to 16 KB of input per run. */
export const MAX_TEST_CHARS = 4000;

export function normalizeOutput(text: string): string[] {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""));
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** The first line where the program's output and the expected output differ, or null when they match. */
export function firstDifference(expected: string, actual: string): Difference | null {
  const want = normalizeOutput(expected);
  const got = normalizeOutput(actual);
  const lines = Math.max(want.length, got.length);
  for (let i = 0; i < lines; i++) {
    if (want[i] !== got[i]) return { line: i + 1, expected: want[i] ?? null, actual: got[i] ?? null };
  }
  return null;
}

/** One sentence a beginner can act on. */
export function describeDifference(d: Difference): string {
  if (d.actual === null) return `Line ${d.line} is missing: your program stopped printing before "${d.expected}".`;
  if (d.expected === null) return `Line ${d.line} is extra: your program also printed "${d.actual}".`;
  return `Line ${d.line}: expected "${d.expected}", but your program printed "${d.actual}".`;
}

/** Judge one finished run against the expected output. */
export function judge(execution: Execution, expected: string): TestOutcome {
  const run = execution.steps.find((s) => s.kind === "run");
  const actual = run?.stdout ?? "";
  switch (execution.state) {
    case "SUCCEEDED": {
      const difference = firstDifference(expected, actual);
      return difference ? { status: "failed", actual, difference } : { status: "passed", actual };
    }
    case "COMPILE_ERROR":
      return { status: "error", actual, message: "The program did not compile. Fix the problems first, then run the tests again." };
    case "RUNTIME_ERROR":
      return {
        status: "error",
        actual,
        message: `The program crashed${run?.exitCode != null ? ` (exit code ${run.exitCode})` : ""}. Open the Terminal tab and run it with this input to see why.`,
      };
    case "TIMEOUT":
      return { status: "error", actual, message: "It ran too long and the time limit stopped it. Look for a loop that never ends, or input it is still waiting for." };
    case "MEMORY_LIMIT":
      return { status: "error", actual, message: "It used too much memory. Look for something that keeps growing." };
    case "REJECTED":
      return { status: "error", actual, message: "The sandbox was busy. Wait a moment and run the tests again." };
    case "CANCELLED":
      return { status: "skipped", message: "Stopped before it finished." };
    default:
      return { status: "error", actual, message: execution.error ?? "Something went wrong on the server's side, not in your code." };
  }
}

export interface TestSummary {
  total: number;
  passed: number;
  failed: number;
  errors: number;
}

export function summarize(tests: OutputTest[], results: Record<string, TestOutcome>): TestSummary {
  let passed = 0;
  let failed = 0;
  let errors = 0;
  for (const t of tests) {
    const r = results[t.id];
    if (r?.status === "passed") passed += 1;
    else if (r?.status === "failed") failed += 1;
    else if (r?.status === "error") errors += 1;
  }
  return { total: tests.length, passed, failed, errors };
}

// ------------------------------------------------------------------ storage
// Tests are kept in this browser, per profile and language (not in the cloud).

export const testsKey = (profileId: string) => `k.tests.${profileId}`;

function valid(value: unknown): value is OutputTest {
  if (!value || typeof value !== "object") return false;
  const t = value as Record<string, unknown>;
  return typeof t.id === "string" && typeof t.name === "string" && typeof t.input === "string" && typeof t.expected === "string";
}

export function loadTests(profileId: string, languageId: string): OutputTest[] {
  const all = load<Record<string, unknown>>(testsKey(profileId), {});
  const list = all && typeof all === "object" ? all[languageId] : undefined;
  return Array.isArray(list) ? list.filter(valid).slice(0, MAX_TESTS) : [];
}

export function saveTests(profileId: string, languageId: string, tests: OutputTest[]): boolean {
  const all = load<Record<string, OutputTest[]>>(testsKey(profileId), {});
  const next = { ...(all && typeof all === "object" ? all : {}) };
  if (tests.length === 0) delete next[languageId];
  else next[languageId] = tests.slice(0, MAX_TESTS);
  return save(testsKey(profileId), next);
}

let counter = 0;
export function newTest(existing: OutputTest[], input = "", expected = ""): OutputTest {
  counter += 1;
  const used = new Set(existing.map((t) => t.name));
  let n = existing.length + 1;
  while (used.has(`Test ${n}`)) n += 1;
  return { id: `t${Date.now().toString(36)}${counter}`, name: `Test ${n}`, input: input.slice(0, MAX_TEST_CHARS), expected: expected.slice(0, MAX_TEST_CHARS) };
}

// ------------------------------------------------------------ sharing as a file
// A teacher writes the tests once, saves them as a file and shares it (Classroom, WhatsApp, a pen drive);
// students open the file in their Tests tab. Only names, inputs and expected outputs travel.

export interface TestsFile {
  languageId: string | null;
  tests: Omit<OutputTest, "id">[];
}

export function exportTests(languageId: string, tests: OutputTest[]): string {
  return JSON.stringify(
    { kairo: "tests", version: 1, languageId, tests: tests.map(({ name, input, expected }) => ({ name, input, expected })) },
    null,
    1,
  );
}

/** Read a tests file; anything that is not one gives a reason a student can understand. */
export function parseTestsFile(text: string): TestsFile | { error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: "This is not a KAIRO tests file (it is not JSON)." };
  }
  if (!data || typeof data !== "object" || (data as { kairo?: unknown }).kairo !== "tests" || !Array.isArray((data as { tests?: unknown }).tests)) {
    return { error: "This is not a KAIRO tests file." };
  }
  const raw = (data as { tests: unknown[] }).tests;
  const tests: Omit<OutputTest, "id">[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const t = item as Record<string, unknown>;
    if (typeof t.input !== "string" || typeof t.expected !== "string") continue;
    tests.push({
      name: (typeof t.name === "string" && t.name.trim() ? t.name : `Test ${tests.length + 1}`).slice(0, 60),
      input: t.input.slice(0, MAX_TEST_CHARS),
      expected: t.expected.slice(0, MAX_TEST_CHARS),
    });
    if (tests.length >= MAX_TESTS) break;
  }
  if (tests.length === 0) return { error: "The file has no tests in it." };
  const languageId = (data as { languageId?: unknown }).languageId;
  return { languageId: typeof languageId === "string" ? languageId : null, tests };
}
