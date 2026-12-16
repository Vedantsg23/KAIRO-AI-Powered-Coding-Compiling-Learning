import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api/client";
import {
  judge,
  loadTests,
  MAX_TESTS,
  newTest,
  saveTests,
  summarize,
  type OutputTest,
  type TestOutcome,
  type TestSummary,
} from "./outputTests";

export interface OutputTestsApi {
  tests: OutputTest[];
  /** Results of the last test run, for the code it ran (see `fresh`). */
  results: Record<string, TestOutcome>;
  /** True when the results belong to the code in the editor now. */
  fresh: boolean;
  running: boolean;
  /** The test running now. */
  current: string | null;
  summary: TestSummary;
  add(input?: string, expected?: string): void;
  /** Tests from a shared file, added after the existing ones (up to the limit); returns how many were added. */
  addMany(tests: Omit<OutputTest, "id">[]): number;
  update(id: string, patch: Partial<Pick<OutputTest, "name" | "input" | "expected">>): void;
  remove(id: string): void;
  /** Run every test, one after another; resolves with the summary (null when nothing ran). */
  runAll(): Promise<TestSummary | null>;
  stop(): void;
}

interface Ran {
  languageId: string;
  source: string;
  results: Record<string, TestOutcome>;
}

/**
 * The Tests tab's state: a profile's tests for the open language (kept in this
 * browser) and the results of running them. Each test is a normal run in the
 * sandbox (the same limits as Run) with the test's input. Results remember the
 * exact code they ran, so they are never shown as if they applied to newer code.
 */
export function useOutputTests(profileId: string, languageId: string, source: string, readSource: () => string): OutputTestsApi {
  const [tests, setTests] = useState<OutputTest[]>(() => loadTests(profileId, languageId));
  const [ran, setRan] = useState<Ran | null>(null);
  const [running, setRunning] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const executionId = useRef<string | null>(null);
  const testsRef = useRef(tests);
  testsRef.current = tests;

  // Another language or profile: its own tests, and no results from the old one.
  useEffect(() => {
    controller.current?.abort();
    setTests(loadTests(profileId, languageId));
    setRan(null);
  }, [profileId, languageId]);

  const change = useCallback(
    (next: OutputTest[]) => {
      setTests(next);
      saveTests(profileId, languageId, next);
    },
    [profileId, languageId],
  );

  const forget = useCallback((id: string) => {
    setRan((r) => {
      if (!r || !(id in r.results)) return r;
      const results = { ...r.results };
      delete results[id];
      return { ...r, results };
    });
  }, []);

  const add = useCallback(
    (input = "", expected = "") => {
      const list = testsRef.current;
      if (list.length >= MAX_TESTS) return;
      change([...list, newTest(list, input, expected)]);
    },
    [change],
  );

  const addMany = useCallback(
    (incoming: Omit<OutputTest, "id">[]) => {
      let list = testsRef.current;
      let added = 0;
      for (const t of incoming) {
        if (list.length >= MAX_TESTS) break;
        const fresh = newTest(list, t.input, t.expected);
        list = [...list, { ...fresh, name: list.some((x) => x.name === t.name) ? fresh.name : t.name }];
        added += 1;
      }
      if (added > 0) change(list);
      return added;
    },
    [change],
  );

  const update = useCallback<OutputTestsApi["update"]>(
    (id, patch) => {
      change(testsRef.current.map((t) => (t.id === id ? { ...t, ...patch } : t)));
      // A changed input or expected output makes that test's old result meaningless.
      if (patch.input !== undefined || patch.expected !== undefined) forget(id);
    },
    [change, forget],
  );

  const remove = useCallback(
    (id: string) => {
      change(testsRef.current.filter((t) => t.id !== id));
      forget(id);
    },
    [change, forget],
  );

  const stop = useCallback(() => {
    controller.current?.abort();
    const id = executionId.current;
    if (id) void api.cancelExecution(id).catch(() => undefined);
  }, []);

  useEffect(() => () => controller.current?.abort(), []);

  const runAll = useCallback(async (): Promise<TestSummary | null> => {
    const list = testsRef.current;
    if (list.length === 0 || controller.current) return null;
    const code = readSource();
    const lang = languageId;
    const own = new AbortController();
    controller.current = own;
    const results: Record<string, TestOutcome> = {};
    setRan({ languageId: lang, source: code, results });
    setRunning(true);
    try {
      for (let i = 0; i < list.length; i++) {
        const test = list[i];
        if (own.signal.aborted) {
          results[test.id] = { status: "skipped", message: "Stopped before it ran." };
          continue;
        }
        setCurrent(test.id);
        executionId.current = null;
        let outcome: TestOutcome;
        let compileError = false;
        let refused = false;
        try {
          const execution = await api.runStream(
            { languageId: lang, source: code, stdin: test.input },
            (snapshot) => {
              executionId.current = snapshot.id;
            },
            own.signal,
          );
          outcome = judge(execution, test.expected);
          compileError = execution.state === "COMPILE_ERROR";
        } catch (error) {
          if (own.signal.aborted) outcome = { status: "skipped", message: "Stopped before it finished." };
          else {
            refused = true;
            outcome = {
              status: "error",
              actual: "",
              message: error instanceof ApiError ? error.message : "The test could not run. Check the connection and try again.",
            };
          }
        }
        results[test.id] = outcome;
        // Code that does not compile, or a server that refuses runs, fails every test the same way.
        if (compileError || refused) {
          for (const rest of list.slice(i + 1)) {
            results[rest.id] = { status: "skipped", message: compileError ? "Not run: the program did not compile." : "Not run: the server could not run the tests." };
          }
          setRan({ languageId: lang, source: code, results: { ...results } });
          break;
        }
        setRan({ languageId: lang, source: code, results: { ...results } });
      }
    } finally {
      if (controller.current === own) controller.current = null;
      executionId.current = null;
      setCurrent(null);
      setRunning(false);
    }
    return summarize(list, results);
  }, [languageId, readSource]);

  const fresh = ran !== null && ran.languageId === languageId && ran.source === source;
  const results = ran && ran.languageId === languageId ? ran.results : {};
  return { tests, results, fresh, running, current, summary: summarize(tests, fresh ? results : {}), add, addMany, update, remove, runAll, stop };
}
