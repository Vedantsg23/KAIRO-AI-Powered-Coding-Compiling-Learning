import { CheckCircle2, CircleSlash, Download, ListChecks, Loader2, Play, Plus, Square, Trash2, Upload, XCircle } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "../ui/primitives";
import { describeDifference, exportTests, MAX_TEST_CHARS, MAX_TESTS, parseTestsFile, type OutputTest, type TestOutcome } from "./outputTests";
import type { OutputTestsApi } from "./useOutputTests";

interface Props {
  api: OutputTestsApi;
  languageId: string;
  /** The main Run is busy: tests wait for it. */
  busy: boolean;
  /** The last run, when it succeeded on the code in the editor now: offered as a ready-made test. */
  lastRun: { input: string; output: string } | null;
}

const FIELD =
  "min-h-[4.5rem] w-full resize-y rounded-md border border-line-strong bg-[var(--cd-terminal)] p-2 font-mono text-[12.5px] text-fg outline-none transition-shadow focus:border-brand focus:ring-2 focus:ring-brand/20";

/**
 * The Tests tab: expected-output tests a beginner can write in plain text (see
 * outputTests.ts). "Fixed" means the code compiles and runs; "correct" means it
 * also prints the right answers.
 */
export function TestsTab({ api, busy, lastRun, languageId }: Props) {
  const { tests, results, fresh, running, summary } = api;
  const ranAny = Object.keys(results).length > 0;
  const picker = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  // A teacher saves the tests as a file and shares it; students open it here.
  const saveFile = () => {
    const url = URL.createObjectURL(new Blob([exportTests(languageId, tests)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `kairo-tests-${languageId}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const openFile = async (file: File) => {
    if (file.size > 200_000) {
      setNote({ ok: false, text: "That file is too big to be a tests file." });
      return;
    }
    const parsed = parseTestsFile(await file.text());
    if ("error" in parsed) {
      setNote({ ok: false, text: parsed.error });
      return;
    }
    const added = api.addMany(parsed.tests);
    const other = parsed.languageId && parsed.languageId !== languageId ? ` They were written for ${parsed.languageId}.` : "";
    setNote(
      added === 0
        ? { ok: false, text: `No room for more: up to ${MAX_TESTS} tests per language.` }
        : { ok: true, text: `Added ${added} ${added === 1 ? "test" : "tests"} from ${file.name}.${other}` },
    );
  };

  return (
    <div className="flex flex-col gap-3 p-3" data-testid="tests-tab">
      <div className="flex flex-wrap items-start gap-2">
        <p className="min-w-[14rem] flex-1 text-xs leading-relaxed text-muted">
          Check that your program prints the <b className="text-fg">right answer</b>. For each test, write the{" "}
          <b className="text-fg">input</b> it reads and the <b className="text-fg">output</b> it should print. KAIRO runs your
          program once for each test and compares.
        </p>
        <div className="flex items-center gap-1.5">
          {running ? (
            <Button size="sm" onClick={api.stop} data-testid="tests-stop">
              <Square size={11} fill="currentColor" /> Stop
            </Button>
          ) : null}
          <Button
            variant="primary"
            size="sm"
            onClick={() => void api.runAll()}
            disabled={tests.length === 0 || running || busy}
            data-testid="tests-run"
            title={tests.length === 0 ? "Add a test first" : busy ? "Wait for the current run to finish" : "Run your program once for each test"}
          >
            {running ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} fill="currentColor" />}
            {running ? "Testing..." : tests.length > 1 ? `Run ${tests.length} tests` : "Run test"}
          </Button>
        </div>
      </div>

      {ranAny && !running && fresh && summary.total > 0 && <SummaryBanner passed={summary.passed} total={summary.total} />}
      {ranAny && !running && !fresh && (
        <p className="rounded-md border border-warn/35 bg-warn/10 px-2.5 py-1.5 text-xs text-fg" data-testid="tests-stale">
          Your code changed after these results, so they are hidden. Run the tests again to check the new code.
        </p>
      )}

      {tests.length === 0 && (
        <div className="flex flex-col items-center gap-1.5 rounded-md border border-dashed border-line-strong px-3 py-5 text-center">
          <ListChecks size={20} className="text-brand-fg" />
          <p className="text-sm font-semibold text-fg">No tests yet</p>
          <p className="max-w-md text-xs text-muted">
            Example: a program that adds two numbers. Input <code className="font-mono text-fg">2 3</code>, expected output{" "}
            <code className="font-mono text-fg">5</code>.
          </p>
        </div>
      )}

      {tests.map((test) => (
        <TestRow
          key={test.id}
          test={test}
          outcome={fresh ? results[test.id] : undefined}
          active={api.current === test.id}
          waiting={running && fresh && !results[test.id] && api.current !== test.id}
          locked={running}
          onChange={(patch) => api.update(test.id, patch)}
          onRemove={() => api.remove(test.id)}
        />
      ))}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => api.add()} disabled={tests.length >= MAX_TESTS || running} data-testid="tests-add">
          <Plus size={13} /> Add a test
        </Button>
        {lastRun && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => api.add(lastRun.input, lastRun.output)}
            disabled={tests.length >= MAX_TESTS || running}
            data-testid="tests-from-run"
            title="A new test with the input and output of your last successful run (check that the output is really right!)"
          >
            <Plus size={13} /> Use my last run as a test
          </Button>
        )}
        {tests.length >= MAX_TESTS && <span className="text-[11px] text-faint">Up to {MAX_TESTS} tests per language.</span>}
        <span className="ml-auto flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => picker.current?.click()}
            disabled={running}
            data-testid="tests-open-file"
            title="Add tests from a file your teacher shared"
          >
            <Upload size={13} /> Open tests file
          </Button>
          <Button size="sm" variant="ghost" onClick={saveFile} disabled={tests.length === 0} data-testid="tests-save-file" title="Save these tests as a file to share">
            <Download size={13} /> Save as file
          </Button>
          <input
            ref={picker}
            type="file"
            accept=".json,application/json"
            className="hidden"
            data-testid="tests-file-input"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void openFile(file);
            }}
          />
        </span>
      </div>
      {note && (
        <p className={`text-xs ${note.ok ? "text-brand-fg" : "text-danger-fg"}`} data-testid="tests-file-note" role="status">
          {note.text}
        </p>
      )}

      <p className="text-[11px] leading-relaxed text-faint">
        How outputs are compared: spaces at the end of a line and empty lines at the end are ignored; everything else must match
        exactly, including capital letters. Each test is a normal run in the sandbox, with the same limits. Tests are saved in this
        browser.
      </p>
    </div>
  );
}

function SummaryBanner({ passed, total }: { passed: number; total: number }) {
  const all = passed === total;
  return (
    <p
      className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-[13px] ${all ? "border-brand/35 bg-brand/10 text-fg" : "border-danger/30 bg-danger/10 text-fg"}`}
      data-testid="tests-summary"
    >
      {all ? <CheckCircle2 size={15} className="shrink-0 text-brand-fg" /> : <XCircle size={15} className="shrink-0 text-danger-fg" />}
      <span>
        <b>
          {passed} of {total} {total === 1 ? "test" : "tests"} passed.
        </b>{" "}
        {all ? "Your program prints the right answers." : "Open a failed test below to see the first line that is different."}
      </span>
    </p>
  );
}

function TestRow({
  test,
  outcome,
  active,
  waiting,
  locked,
  onChange,
  onRemove,
}: {
  test: OutputTest;
  outcome: TestOutcome | undefined;
  active: boolean;
  waiting: boolean;
  locked: boolean;
  onChange(patch: Partial<Pick<OutputTest, "name" | "input" | "expected">>): void;
  onRemove(): void;
}) {
  const status = active ? "running" : waiting ? "waiting" : (outcome?.status ?? "new");
  const border =
    status === "passed" ? "border-brand/40" : status === "failed" || status === "error" ? "border-danger/35" : "border-line";
  return (
    <article className={`rounded-md border bg-surface p-2.5 ${border}`} data-testid="test-row" data-status={status}>
      <div className="flex items-center gap-2">
        <input
          value={test.name}
          onChange={(e) => onChange({ name: e.target.value.slice(0, 60) })}
          aria-label="Test name"
          disabled={locked}
          className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-[13px] font-semibold text-fg outline-none hover:border-line focus:border-brand"
        />
        <StatusChip status={status} />
        <Button variant="ghost" size="icon" onClick={onRemove} disabled={locked} aria-label={`Delete ${test.name}`} data-testid="test-delete">
          <Trash2 size={14} />
        </Button>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold uppercase tracking-wider text-faint">
          Input
          <textarea
            value={test.input}
            onChange={(e) => onChange({ input: e.target.value.slice(0, MAX_TEST_CHARS) })}
            spellCheck={false}
            disabled={locked}
            placeholder={"(nothing)\ne.g. 2 3"}
            data-testid="test-input"
            className={FIELD}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold uppercase tracking-wider text-faint">
          Expected output
          <textarea
            value={test.expected}
            onChange={(e) => onChange({ expected: e.target.value.slice(0, MAX_TEST_CHARS) })}
            spellCheck={false}
            disabled={locked}
            placeholder="e.g. 5"
            data-testid="test-expected"
            className={FIELD}
          />
        </label>
      </div>
      {outcome?.status === "failed" && (
        <div className="mt-2 flex flex-col gap-1.5">
          <p className="text-xs text-danger-fg" data-testid="test-difference">
            {describeDifference(outcome.difference)}
          </p>
          <details className="text-xs text-muted">
            <summary className="cursor-pointer select-none">What your program printed</summary>
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-[var(--cd-terminal)] p-2 font-mono text-[12px] text-fg">
              {outcome.actual || "(nothing)"}
            </pre>
          </details>
        </div>
      )}
      {(outcome?.status === "error" || outcome?.status === "skipped") && (
        <p className={`mt-2 text-xs ${outcome.status === "error" ? "text-danger-fg" : "text-muted"}`} data-testid="test-message">
          {outcome.message}
        </p>
      )}
    </article>
  );
}

function StatusChip({ status }: { status: string }) {
  const base = "flex shrink-0 items-center gap-1 rounded border px-1.5 py-px font-mono text-[10px] font-bold uppercase tracking-wider";
  switch (status) {
    case "passed":
      return (
        <span className={`${base} border-brand/40 bg-brand/10 text-brand-fg`}>
          <CheckCircle2 size={11} /> Passed
        </span>
      );
    case "failed":
      return (
        <span className={`${base} border-danger/35 bg-danger/10 text-danger-fg`}>
          <XCircle size={11} /> Wrong answer
        </span>
      );
    case "error":
      return (
        <span className={`${base} border-danger/35 bg-danger/10 text-danger-fg`}>
          <XCircle size={11} /> Did not finish
        </span>
      );
    case "skipped":
      return (
        <span className={`${base} border-line-strong text-faint`}>
          <CircleSlash size={11} /> Not run
        </span>
      );
    case "running":
      return (
        <span className={`${base} border-brand/40 text-brand-fg`}>
          <Loader2 size={11} className="animate-spin" /> Running
        </span>
      );
    case "waiting":
      return <span className={`${base} border-line-strong text-faint`}>Waiting</span>;
    default:
      return null;
  }
}
