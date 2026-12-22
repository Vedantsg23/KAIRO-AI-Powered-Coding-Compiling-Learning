import {
  Braces,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Cpu,
  Download,
  Eraser,
  FastForward,
  FileUp,
  Loader2,
  NotebookPen,
  Play,
  Plus,
  RotateCcw,
  Square,
  SquareTerminal,
  Trash2,
  Type,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { api, ApiError } from "../api/client";
import type { Category, Execution } from "../api/types";
import { Markdown } from "../assistant/Markdown";
import { noteFor } from "../diagnostics/notes";
import { setNotebookSymbols } from "../editor/intellisense/providers";
import type { Theme } from "../lib/hooks";
import { sourceHash } from "../lib/hash";
import { load, save } from "../lib/storage";
import type { LiveProblem } from "../live/analyze";
import { Button, Kbd } from "../ui/primitives";
import { SplitPane } from "../ui/SplitPane";
import { useToast } from "../ui/Toast";
import { CellChecker } from "./cellCheck";
import { CellEditor, type CellEditorHandle } from "./CellEditor";
import { changedLines, formatBytes, MAX_UPLOAD, safeHtml, snippetFor } from "./outputs";
import { useBrowserKernel, type KernelStatus } from "./kernel/browserKernel";
import type { KernelFile, KernelVariable, MimeBundle } from "./kernel/protocol";
import {
  applyRun,
  cellsUpTo,
  fromIpynb,
  newCell,
  parseRun,
  runSource,
  STARTER_NOTEBOOK,
  toIpynb,
  type Cell,
  type CellOutput,
  type CellType,
  type Notebook,
} from "./model";

interface Props {
  /** Where this profile's notebook is kept in the browser. */
  storageKey: string;
  theme: Theme;
  fontSize: number;
  /** Is the Python sandbox installed on the server? */
  available: boolean;
  /** Saarthi's AI model is reachable (for "Ask Saarthi" on errors). */
  saarthi: boolean;
  /** Saarthi may propose patches (help level "full"). */
  canFix?: boolean;
  /** Typo Guard and Saarthi Tips extensions. */
  insights: { typos: boolean; tips: boolean };
  onClose(): void;
}

interface LogEntry {
  id: number;
  kind: "run" | "console" | "info";
  title: string;
  lines: { text: string; tone?: "out" | "err" | "result" | "ok" | "bad" | "muted" }[];
}

/** Error codes of the notebook profile, per exception (as the server classifies them). */
const CODES: [RegExp, string, Category][] = [
  [/^(SyntaxError|IndentationError|TabError)\b/, "NB_SYNTAX_ERROR", "syntax"],
  [/^(NameError|UnboundLocalError)\b/, "NB_NAME_ERROR", "name"],
  [/^TypeError\b/, "NB_TYPE_ERROR", "type"],
  [/^(IndexError|KeyError)\b/, "NB_INDEX_ERROR", "runtime"],
  [/^ZeroDivisionError\b/, "NB_ZERO_DIVISION", "runtime"],
  [/^ValueError\b/, "NB_VALUE_ERROR", "runtime"],
  [/^(ModuleNotFoundError|ImportError)\b/, "NB_MODULE_NOT_FOUND", "build"],
  [/^RecursionError\b/, "NB_RECURSION_ERROR", "memory"],
  [/^MemoryError\b/, "NB_MEMORY_ERROR", "memory"],
  [/^EOFError\b/, "NB_EOF_ERROR", "runtime"],
  [/^Interrupted\b/, "NB_INTERRUPTED", "timeout"],
];

/** Which kernel runs the cells: Python in this browser (Pyodide) or a fresh Python per run in the server's sandbox. */
export type KernelMode = "browser" | "sandbox";

/** Saarthi's fix for a cell's error: proposed, applied, then checked by running the cell again. */
interface CellFix {
  state: "asking" | "ready" | "applied" | "fixed" | "still" | "error";
  /** The cell's code the fix was made for. */
  base: string;
  patched?: string;
  summary?: string;
  confidence?: "low" | "medium" | "high";
  /** Why no fix came back. */
  message?: string;
}

/** The code of an error read from a saved notebook (runs here get theirs from the server). */
function codeOf(summary: string): [string, Category] {
  for (const [pattern, code, category] of CODES) if (pattern.test(summary)) return [code, category];
  return ["NB_RUNTIME_ERROR", "runtime"];
}

function loadNotebook(key: string): Notebook {
  const stored = load<Notebook | null>(key, null);
  if (stored && Array.isArray(stored.cells) && stored.cells.length > 0) return stored;
  return { ...STARTER_NOTEBOOK, cells: STARTER_NOTEBOOK.cells.map((c) => newCell(c.type, c.source)) };
}

const maxCount = (nb: Notebook) => nb.cells.reduce((n, c) => Math.max(n, c.count ?? 0), 0);

/** Run the notebook's program and wait for the result (one streamed request); unmounting stops waiting. */
async function runToEnd(body: { languageId: string; source: string; stdin: string }, stops: Set<() => void>): Promise<Execution> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  stops.add(stop);
  try {
    return await api.runStream(body, undefined, controller.signal);
  } finally {
    stops.delete(stop);
  }
}

let logSeq = 1;

/**
 * KAIRO's Jupyter-style notebook for Python: code and Markdown cells, shared
 * variables, Out[n] values, tracebacks per cell, a terminal of its own with a
 * console, live checks while typing, and .ipynb import/export.
 *
 * Each run happens in the same sandbox as programs: running a cell replays
 * the code cells from the first one to it in a fresh interpreter
 * (infra/containers/python/notebook.py), so results never depend on hidden
 * state left over from an earlier run.
 */
export function NotebookView({ storageKey, theme, fontSize, available, saarthi, canFix = true, insights, onClose }: Props) {
  const toast = useToast();
  const [nb, setNb] = useState<Notebook>(() => loadNotebook(storageKey));
  const nbRef = useRef(nb);
  nbRef.current = nb;
  const counter = useRef(maxCount(nb));
  const [selected, setSelected] = useState<string>(() => nb.cells[0]?.id ?? "");
  const [editingText, setEditingText] = useState<Set<string>>(() => new Set());
  const [running, setRunning] = useState<{ ids: string[]; console: boolean } | null>(null);
  const runningRef = useRef(running);
  runningRef.current = running;
  const [problems, setProblems] = useState<Record<string, LiveProblem[]>>({});
  const [stdin, setStdin] = useState<string>(() => load(`${storageKey}.stdin`, ""));
  const [log, setLog] = useState<LogEntry[]>([]);
  const [banner, setBanner] = useState<string | null>(null);
  const [terminalOpen, setTerminalOpen] = useState<boolean>(() => load("k.nb.terminal", true));
  const [answers, setAnswers] = useState<Record<string, { state: "asking" | "done" | "error"; text: string }>>({});
  const editors = useRef(new Map<string, CellEditorHandle>());
  const stops = useRef(new Set<() => void>());
  const fileInput = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // The browser kernel (Pyodide in a Web Worker): variables live on between cells, like Jupyter.
  const [mode, setMode] = useState<KernelMode>(() => (load<string>("k.nb.kernel", "browser") === "sandbox" ? "sandbox" : "browser"));
  const { kernel, status: kernelStatus } = useBrowserKernel();
  const [variables, setVariables] = useState<KernelVariable[]>([]);
  const [files, setFiles] = useState<KernelFile[]>([]);
  const [fixes, setFixes] = useState<Record<string, CellFix>>({});
  const fixesRef = useRef(fixes);
  fixesRef.current = fixes;
  const variablesRef = useRef(variables);
  variablesRef.current = variables;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  useEffect(() => void save("k.nb.kernel", mode), [mode]);
  useEffect(() => {
    if (mode === "browser") void kernel.start().catch(() => undefined);
    else kernel.stop();
  }, [mode, kernel]);

  // Keep the notebook (with its outputs) and the input in this browser: a moment after
  // each change, and right away when the page is left or the notebook closed.
  useEffect(() => {
    const timer = window.setTimeout(() => save(storageKey, nb), 400);
    return () => window.clearTimeout(timer);
  }, [nb, storageKey]);
  useEffect(() => {
    const flush = () => save(storageKey, nbRef.current);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [storageKey]);
  useEffect(() => void save(`${storageKey}.stdin`, stdin), [stdin, storageKey]);
  useEffect(() => void save("k.nb.terminal", terminalOpen), [terminalOpen]);
  useEffect(() => () => stops.current.forEach((stop) => stop()), []);

  // ------------------------------------------------------------ live check
  const checker = useRef<CellChecker | null>(null);
  useEffect(() => {
    checker.current = new CellChecker((result) => {
      const cell = nbRef.current.cells.find((c) => c.id === result.cellId);
      if (!cell || cell.source !== result.text) return; // edited since
      setProblems((all) => ({ ...all, [result.cellId]: result.problems }));
      setNotebookSymbols(result.symbols);
    }, insights);
    return () => {
      checker.current?.dispose();
      checker.current = null;
      setNotebookSymbols([]);
    };
    // One checker for the view; the options are updated below.
  }, []);
  useEffect(() => checker.current?.setOptions(insights), [insights]);
  const checkTimers = useRef(new Map<string, number>());
  const scheduleCheck = useCallback((cellId: string, urgent = false) => {
    const timers = checkTimers.current;
    window.clearTimeout(timers.get(cellId));
    timers.set(
      cellId,
      window.setTimeout(() => {
        const cells = nbRef.current.cells;
        const index = cells.findIndex((c) => c.id === cellId);
        const cell = cells[index];
        if (!cell || cell.type !== "code") return;
        const before = cells.slice(0, index).filter((c) => c.type === "code").map((c) => c.source);
        checker.current?.check(cellId, cell.source, before, urgent);
      }, urgent ? 220 : 400),
    );
  }, []);
  // Check every code cell when the notebook opens, and when cells are added, moved or imported.
  const cellKey = nb.cells.map((c) => `${c.id}:${c.type}`).join(" ");
  useEffect(() => {
    nbRef.current.cells.forEach((c) => c.type === "code" && scheduleCheck(c.id));
  }, [cellKey, scheduleCheck]);
  useEffect(() => () => checkTimers.current.forEach((t) => window.clearTimeout(t)), []);

  // ------------------------------------------------------------ editing
  const update = useCallback((fn: (cells: Cell[]) => Cell[]) => setNb((current) => ({ ...current, cells: fn(current.cells) })), []);

  const setSource = useCallback(
    (id: string, source: string) => {
      update((cells) => cells.map((c) => (c.id === id ? { ...c, source } : c)));
      scheduleCheck(id, true);
    },
    [update, scheduleCheck],
  );

  const focusCell = useCallback((id: string, position?: "start" | "end") => {
    setSelected(id);
    // Wait for a new cell's editor to mount.
    window.setTimeout(() => {
      const editor = editors.current.get(id);
      if (editor) editor.focus(position);
      else document.querySelector<HTMLElement>(`[data-cell-id="${id}"]`)?.focus();
      document.querySelector(`[data-cell-id="${id}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 30);
  }, []);

  const insert = useCallback(
    (at: number, type: CellType = "code", source = "") => {
      const cell = newCell(type, source);
      update((cells) => [...cells.slice(0, at), cell, ...cells.slice(at)]);
      if (type === "markdown") setEditingText((s) => new Set(s).add(cell.id));
      focusCell(cell.id);
      return cell;
    },
    [update, focusCell],
  );

  const indexOf = (id: string) => nbRef.current.cells.findIndex((c) => c.id === id);

  const remove = useCallback(
    (id: string) => {
      const cells = nbRef.current.cells;
      const index = cells.findIndex((c) => c.id === id);
      if (index < 0) return;
      const removed = cells[index];
      const next = cells.length > 1 ? cells[Math.min(index + 1, cells.length - 1)] ?? cells[index - 1] : null;
      update((all) => {
        const rest = all.filter((c) => c.id !== id);
        return rest.length ? rest : [newCell()];
      });
      if (next && next.id !== id) setSelected(next.id);
      toast.show({
        tone: "info",
        title: "Cell deleted",
        action: { label: "Undo", onClick: () => update((all) => [...all.slice(0, index), removed, ...all.slice(index)]) },
      });
    },
    [update, toast],
  );

  const move = useCallback(
    (id: string, by: -1 | 1) =>
      update((cells) => {
        const i = cells.findIndex((c) => c.id === id);
        const j = i + by;
        if (i < 0 || j < 0 || j >= cells.length) return cells;
        const copy = [...cells];
        [copy[i], copy[j]] = [copy[j], copy[i]];
        return copy;
      }),
    [update],
  );

  const setType = useCallback(
    (id: string, type: CellType) => {
      update((cells) => cells.map((c) => (c.id === id ? { ...c, type, output: type === "markdown" ? null : c.output, count: type === "markdown" ? null : c.count } : c)));
      if (type === "markdown") setEditingText((s) => new Set(s).add(id));
      else scheduleCheck(id);
    },
    [update, scheduleCheck],
  );

  const duplicate = useCallback(
    (id: string) => {
      const index = indexOf(id);
      const cell = nbRef.current.cells[index];
      if (cell) insert(index + 1, cell.type, cell.source);
    },
    [insert],
  );

  // ------------------------------------------------------------ running
  const addLog = useCallback((entry: Omit<LogEntry, "id">) => setLog((all) => [...all.slice(-60), { ...entry, id: logSeq++ }]), []);

  /** Browser kernel: run the given code cells one by one (or a console line) in the kernel's namespace. */
  const executeBrowser = useCallback(
    async (ids: string[], consoleLine?: string) => {
      if (runningRef.current) return;
      setBanner(null);
      setRunning({ ids: [], console: consoleLine !== undefined });
      try {
        await kernel.start();
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        setBanner(`Python could not start in this browser (${why}). Check the connection, or switch the kernel to "Sandbox" to run on the server.`);
        addLog({ kind: "info", title: "Kernel not started", lines: [{ text: why, tone: "bad" }] });
        setRunning(null);
        return;
      }
      try {
        if (consoleLine !== undefined) {
          const lines: LogEntry["lines"] = [];
          const outcome = await kernel.run(consoleLine, 0, stdin, {
            onStream: (name, text) => lines.push({ text: text.replace(/\n$/, ""), tone: name === "stdout" ? "out" : "err" }),
            onDisplay: (data) => lines.push({ text: data["image/png"] ? "[figure: shown in the cells only]" : (data["text/plain"] ?? ""), tone: "result" }),
          });
          counter.current += 1;
          if (outcome.result) lines.push({ text: `Out[${counter.current}]: ${outcome.result["text/plain"] ?? ""}`, tone: "result" });
          if (outcome.error) lines.push({ text: outcome.error.traceback || `${outcome.error.ename}: ${outcome.error.evalue}`, tone: "bad" });
          if (outcome.interrupted) lines.push({ text: "Interrupted: the kernel restarted, so the notebook's variables are gone.", tone: "bad" });
          else setVariables(outcome.variables);
          addLog({ kind: "console", title: `In [${counter.current}]: ${consoleLine}`, lines: lines.length ? lines : [{ text: "(no output)", tone: "muted" }] });
          return;
        }
        const lines: LogEntry["lines"] = [];
        const started = performance.now();
        let ran = 0;
        for (const id of ids) {
          const cell = nbRef.current.cells.find((c) => c.id === id);
          if (!cell || cell.type !== "code") continue;
          const source = editors.current.get(id)?.getValue() ?? cell.source;
          const number = nbRef.current.cells.filter((c) => c.type === "code").findIndex((c) => c.id === id) + 1;
          setRunning({ ids: [id], console: false });
          let output: CellOutput = { stdout: "", stderr: "", result: null, error: null, displays: [] };
          let frame = 0;
          const show = () => {
            frame = 0;
            const snapshot = { ...output };
            setNb((current) => ({ ...current, cells: current.cells.map((c) => (c.id === id ? { ...c, output: snapshot, ranSource: source } : c)) }));
          };
          const later = () => {
            if (!frame) frame = window.requestAnimationFrame(show);
          };
          const outcome = await kernel.run(source, number, stdin, {
            onStream: (name, text) => {
              output = { ...output, [name]: output[name] + text };
              later();
            },
            onDisplay: (data) => {
              output = { ...output, displays: [...(output.displays ?? []), data] };
              later();
            },
          });
          if (frame) window.cancelAnimationFrame(frame);
          output = { ...output, stdout: output.stdout.replace(/\n$/, ""), stderr: output.stderr.replace(/\n$/, "") };
          if (outcome.result) output = { ...output, result: outcome.result["text/plain"] ?? "", resultData: outcome.result };
          if (outcome.interrupted) {
            output = {
              ...output,
              error: {
                line: 0,
                summary: "Interrupted: the kernel was restarted, so the notebook's variables are gone. Run the cells again.",
                traceback: "",
                code: "NB_INTERRUPTED",
                category: "timeout",
              },
            };
          } else if (outcome.error) {
            const summary = `${outcome.error.ename}: ${outcome.error.evalue}`;
            const [code, category] = codeOf(summary);
            output = { ...output, error: { line: outcome.error.line, summary, traceback: outcome.error.traceback, code, category } };
          }
          counter.current += 1;
          const count = counter.current;
          const finished = output;
          setNb((current) => ({ ...current, cells: current.cells.map((c) => (c.id === id ? { ...c, output: finished, count, ranSource: source } : c)) }));
          if (!outcome.interrupted) setVariables(outcome.variables);
          ran += 1;
          if (finished.stdout) lines.push({ text: finished.stdout, tone: "out" });
          if (finished.stderr) lines.push({ text: finished.stderr, tone: "err" });
          if (finished.error) {
            lines.push({ text: `✖ cell ${number}${finished.error.line ? `, line ${finished.error.line}` : ""}: ${finished.error.summary}`, tone: "bad" });
            break; // like Jupyter's "Run all": stop at the first error
          }
        }
        const ms = Math.round(performance.now() - started);
        if (!lines.some((l) => l.tone === "bad")) {
          lines.push({ text: `✓ ${ran} cell${ran === 1 ? "" : "s"} ran in ${ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`}`, tone: "ok" });
        }
        addLog({ kind: "run", title: ids.length === 1 ? `Run cell ${nbRef.current.cells.filter((c) => c.type === "code").findIndex((c) => c.id === ids[0]) + 1}` : `Run ${ran} cells`, lines });
        // Cells may have written files: keep the Files list current.
        void kernel.files().then(setFiles, () => undefined);
      } finally {
        setRunning(null);
      }
    },
    [kernel, stdin, addLog],
  );

  /** Run the code cells up to `index` (plus a console line), then show the outputs. */
  const execute = useCallback(
    async (index: number, consoleLine?: string) => {
      if (runningRef.current) return;
      if (mode === "browser") {
        const cell = nbRef.current.cells[index];
        return executeBrowser(cell && cell.type === "code" ? [cell.id] : [], consoleLine);
      }
      if (!available) {
        setBanner("The Python sandbox is not installed on this server, so notebooks cannot run yet.");
        return;
      }
      // The exact text in each cell's editor at this moment: a run started by a key
      // press right after typing must include the last keystroke, which the
      // notebook's state may not have caught up with yet.
      const ran = cellsUpTo(nbRef.current, index).map((c) => ({ id: c.id, source: editors.current.get(c.id)?.getValue() ?? c.source }));
      const sources = ran.map((r) => r.source);
      if (consoleLine !== undefined) sources.push(consoleLine);
      if (sources.length === 0) return;
      setBanner(null);
      setRunning({ ids: consoleLine !== undefined ? [] : ran.map((r) => r.id), console: consoleLine !== undefined });
      try {
        const final = await runToEnd({ languageId: "notebook", source: runSource(sources), stdin }, stops.current);
        const step = final.steps.find((s) => s.kind === "run");
        const outputs = parseRun(step?.stdout ?? "", step?.stderr ?? "");
        const truncated = !!(step?.stdoutTruncated || step?.stderrTruncated);
        if (final.state === "REJECTED" || (outputs.size === 0 && (final.state === "INTERNAL_ERROR" || final.state === "CANCELLED"))) {
          setBanner(final.error || final.summary);
          addLog({ kind: "info", title: "Run not started", lines: [{ text: final.error || final.summary, tone: "bad" }] });
          return;
        }
        // Why the sandbox stopped the run, if it did (time, memory, output limits).
        const limit = final.diagnostics.find((d) => d.code.startsWith("LIMIT_") || d.code.startsWith("RUNTIME_SIGNAL"));
        const end = { state: final.state, summary: final.summary, truncated, code: limit?.code, category: limit?.category };
        if (consoleLine !== undefined) {
          const n = sources.length;
          const own = outputs.get(n);
          const failedEarlier = [...outputs.entries()].find(([k, o]) => k < n && o.error);
          const lines: LogEntry["lines"] = [];
          if (failedEarlier) {
            lines.push({ text: `A cell above failed first (cell ${failedEarlier[0]}): ${failedEarlier[1].error!.summary}`, tone: "bad" });
          } else if (own) {
            if (own.stdout) lines.push({ text: own.stdout, tone: "out" });
            if (own.stderr) lines.push({ text: own.stderr, tone: "err" });
            if (own.result !== null) lines.push({ text: `Out[${counter.current + 1}]: ${own.result}`, tone: "result" });
            if (own.error) lines.push({ text: (own.error.traceback ? `${own.error.traceback}\n` : "") + own.error.summary, tone: "bad" });
            if (!own.error && end.state !== "SUCCEEDED" && end.state !== "RUNTIME_ERROR") lines.push({ text: final.summary, tone: "bad" });
          } else {
            lines.push({ text: final.summary, tone: "bad" });
          }
          counter.current += 1;
          addLog({ kind: "console", title: `In [${counter.current}]: ${consoleLine}`, lines: lines.length ? lines : [{ text: "(no output)", tone: "muted" }] });
          return;
        }
        // Codes and categories from the server's diagnostics, per cell.
        for (const d of final.diagnostics) {
          const m = /^Cell (\d+), line \d+: /.exec(d.message);
          const target = m ? outputs.get(Number(m[1])) : undefined;
          if (target?.error) Object.assign(target.error, { code: d.code, category: d.category });
        }
        const before = counter.current;
        counter.current = applyRun(nbRef.current, ran, outputs, end, before).counter;
        // Applied to the latest cells: text typed during the run stays, and its output is marked as edited since.
        setNb((current) => applyRun(current, ran, outputs, end, before).notebook);
        // The run's terminal log.
        const lines: LogEntry["lines"] = [];
        ran.forEach((_cell, k) => {
          const o = outputs.get(k + 1);
          if (!o) return;
          if (o.stdout) lines.push({ text: o.stdout, tone: "out" });
          if (o.stderr) lines.push({ text: o.stderr, tone: "err" });
          if (o.error) lines.push({ text: `✖ cell ${k + 1}, line ${o.error.line}: ${o.error.summary}`, tone: "bad" });
        });
        const runStep = final.steps.find((s) => s.kind === "run");
        const ms = runStep?.durationMs ?? runStep?.wallMs;
        lines.push({
          text: final.state === "SUCCEEDED" ? `✓ ${ran.length} cell${ran.length === 1 ? "" : "s"} ran${ms ? ` in ${ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`}` : ""}` : final.summary,
          tone: final.state === "SUCCEEDED" ? "ok" : "bad",
        });
        addLog({ kind: "run", title: ran.length === 1 ? "Run cell 1" : `Run cells 1–${ran.length}`, lines });
      } catch (error) {
        const message = error instanceof ApiError ? error.message : "Cannot reach the server. Check your connection and try again.";
        setBanner(message);
        addLog({ kind: "info", title: "Run failed", lines: [{ text: message, tone: "bad" }] });
      } finally {
        setRunning(null);
      }
    },
    [available, stdin, addLog, mode, executeBrowser],
  );

  const runCell = useCallback(
    (id: string, mode: "next" | "stay" | "insert") => {
      const cells = nbRef.current.cells;
      const index = cells.findIndex((c) => c.id === id);
      const cell = cells[index];
      if (!cell) return;
      if (cell.type === "markdown") {
        setEditingText((s) => {
          const next = new Set(s);
          next.delete(id);
          return next;
        });
      } else {
        void execute(index);
      }
      if (mode === "insert") insert(index + 1);
      else if (mode === "next") {
        const after = cells[index + 1];
        if (after) focusCell(after.id, "start");
        else insert(index + 1);
      }
    },
    [execute, insert, focusCell],
  );
  const runCellRef = useRef(runCell);
  runCellRef.current = runCell;

  const runAll = useCallback(() => {
    const cells = nbRef.current.cells;
    let last = -1;
    cells.forEach((c, i) => c.type === "code" && (last = i));
    setEditingText(new Set());
    if (mode === "browser") void executeBrowser(cells.filter((c) => c.type === "code").map((c) => c.id));
    else if (last >= 0) void execute(last);
  }, [execute, executeBrowser, mode]);

  const clearOutputs = useCallback(() => {
    update((cells) => cells.map((c) => ({ ...c, output: null, count: null, ranSource: undefined })));
    counter.current = 0;
    setAnswers({});
    setFixes({});
    addLog(
      mode === "browser"
        ? { kind: "info", title: "Outputs cleared", lines: [{ text: "The kernel keeps its variables; Restart clears them too.", tone: "muted" }] }
        : { kind: "info", title: "Kernel restarted", lines: [{ text: "Outputs cleared. The next run starts from a fresh interpreter (every run does).", tone: "muted" }] },
    );
  }, [update, addLog, mode]);

  /** Browser kernel: a fresh Python (variables and uploaded files are gone); with `thenRunAll`, run every cell again. */
  const restartKernel = useCallback(
    async (thenRunAll = false) => {
      counter.current = 0;
      setVariables([]);
      setFiles([]);
      addLog({ kind: "info", title: "Kernel restarted", lines: [{ text: "A fresh Python: the notebook's variables and uploaded files are gone.", tone: "muted" }] });
      try {
        await kernel.restart();
      } catch {
        return; // the status line says why
      }
      if (thenRunAll) void executeBrowser(nbRef.current.cells.filter((c) => c.type === "code").map((c) => c.id));
    },
    [kernel, addLog, executeBrowser],
  );

  /** Stop the running cell: the browser kernel can only be stopped by restarting it. */
  const interrupt = useCallback(() => {
    if (mode !== "browser") return;
    kernel.stop();
    void kernel.start().catch(() => undefined);
    setVariables([]);
    setFiles([]);
  }, [kernel, mode]);

  const uploadFiles = useCallback(
    async (list: File[]) => {
      if (!list.length) return;
      const big = list.find((f) => f.size > MAX_UPLOAD);
      if (big) {
        toast.show({ tone: "error", title: `${big.name} is too large`, body: `The browser kernel takes files up to ${formatBytes(MAX_UPLOAD)}.` });
        return;
      }
      try {
        setFiles(await kernel.upload(list));
        toast.show({ tone: "success", title: `Uploaded ${list.length === 1 ? list[0].name : `${list.length} files`}`, body: 'Open it in a cell with open("name") or pandas.read_csv("name").' });
      } catch (error) {
        toast.show({ tone: "error", title: "Upload failed", body: error instanceof Error ? error.message : String(error) });
      }
    },
    [kernel, toast],
  );
  const downloadFile = useCallback(
    async (name: string) => {
      const data = await kernel.read(name).catch(() => null);
      if (!data) {
        toast.show({ tone: "error", title: "File not found", body: `${name} is no longer in the kernel.` });
        return;
      }
      const url = URL.createObjectURL(new Blob([data]));
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    [kernel, toast],
  );
  const deleteFile = useCallback(async (name: string) => setFiles(await kernel.remove(name).catch(() => [])), [kernel]);
  const refreshFiles = useCallback(() => void kernel.files().then(setFiles, () => undefined), [kernel]);

  const switchMode = useCallback(
    (next: KernelMode) => {
      if (next === modeRef.current) return;
      setMode(next);
      setVariables([]);
      setFiles([]);
      addLog(
        next === "browser"
          ? { kind: "info", title: "Kernel: Python in this browser", lines: [{ text: "Cells run one at a time and keep their variables, like Jupyter. Upload files and pip-install packages in the Files tab and with %pip.", tone: "muted" }] }
          : { kind: "info", title: "Kernel: server sandbox", lines: [{ text: "Each run starts a fresh Python 3.12 on the server and replays the code cells from the top.", tone: "muted" }] },
      );
    },
    [addLog],
  );

  const runConsole = useCallback(
    (line: string) => {
      const cells = nbRef.current.cells;
      let last = -1;
      cells.forEach((c, i) => c.type === "code" && (last = i));
      void execute(last, line);
    },
    [execute],
  );

  // ------------------------------------------------------------ Saarthi on errors
  const askSaarthi = useCallback(async (cell: Cell) => {
    const error = cell.output?.error;
    if (!error) return;
    const cells = nbRef.current.cells;
    const index = cells.findIndex((c) => c.id === cell.id);
    // The code that produced this error (cells edited since are asked about as they ran).
    const code = cellsUpTo(nbRef.current, index)
      .map((c, i) => `# --- cell ${i + 1} ---\n${c.ranSource ?? c.source}`)
      .join("\n\n");
    setAnswers((a) => ({ ...a, [cell.id]: { state: "asking", text: "" } }));
    try {
      const answer = await api.ask({
        question: `This Jupyter notebook cell (the last one below) stops with "${error.summary}". Why, and how do I fix it?`,
        languageId: "python",
        source: code,
      });
      setAnswers((a) => ({ ...a, [cell.id]: { state: "done", text: answer.answer } }));
    } catch (e) {
      setAnswers((a) => ({ ...a, [cell.id]: { state: "error", text: e instanceof ApiError ? e.message : "Saarthi could not be reached." } }));
    }
  }, []);

  /** Ask Saarthi for a patch to the cell that failed; it is checked by running the cell again. */
  const suggestCellFix = useCallback(async (cell: Cell) => {
    const error = cell.output?.error;
    if (!error) return;
    const base = cell.ranSource ?? cell.source;
    if (!base.trim()) return;
    setFixes((f) => ({ ...f, [cell.id]: { state: "asking", base } }));
    try {
      // Names the earlier cells defined, so Saarthi does not "fix" them as undefined.
      const names = modeRef.current === "browser" ? variablesRef.current.map((v) => v.name) : [];
      let message = error.summary.slice(0, 480);
      if (names.length) {
        const context = ` (defined by earlier cells: ${names.join(", ")})`;
        if (message.length + context.length <= 500) message += context;
      }
      const lines = base.split("\n").length;
      const proposal = await api.fixSource({
        languageId: "python",
        context: "notebook-cell",
        source: base,
        sourceHash: await sourceHash(base),
        problems: [
          {
            message,
            line: Math.min(Math.max(1, error.line || 1), lines),
            severity: "error",
            code: error.code ?? null,
            checker: "notebook kernel, when the cell ran",
          },
        ],
      });
      setFixes((f) => ({ ...f, [cell.id]: { state: "ready", base, patched: proposal.patchedSource, summary: proposal.summary, confidence: proposal.confidence } }));
    } catch (e) {
      setFixes((f) => ({ ...f, [cell.id]: { state: "error", base, message: e instanceof ApiError ? e.message : "Saarthi could not be reached." } }));
    }
  }, []);

  const applyCellFix = useCallback(
    (id: string) => {
      const fix = fixesRef.current[id];
      const cell = nbRef.current.cells.find((c) => c.id === id);
      if (!fix?.patched || !cell) return;
      const editor = editors.current.get(id);
      const now = editor?.getValue() ?? cell.source;
      if (now !== fix.base) {
        toast.show({ tone: "info", title: "The cell changed", body: "Saarthi's fix was made for the code as it ran. Run the cell, then ask for a fix again." });
        return;
      }
      const lines = fix.base.split("\n");
      if (editor) editor.applyEdits([{ startLine: 1, startColumn: 1, endLine: lines.length, endColumn: lines[lines.length - 1].length + 1, text: fix.patched }]);
      else setSource(id, fix.patched);
      setFixes((f) => ({ ...f, [id]: { ...fix, state: "applied" } }));
      // Run it: the new output shows whether the fix worked.
      window.setTimeout(() => runCellRef.current(id, "stay"), 0);
    },
    [toast, setSource],
  );
  const dismissFix = useCallback((id: string) => setFixes(({ [id]: _gone, ...rest }) => rest), []);

  // A fix is checked by the cell's next run; a run of other code retires it.
  useEffect(() => {
    if (running) return;
    setFixes((all) => {
      let changed = false;
      const next: Record<string, CellFix> = {};
      for (const [id, fix] of Object.entries(all)) {
        const cell = nb.cells.find((c) => c.id === id);
        let keep: CellFix | null = fix;
        if (!cell || cell.type !== "code") keep = null;
        else if (fix.state === "applied" && cell.output && cell.ranSource === fix.patched) keep = { ...fix, state: cell.output.error ? "still" : "fixed" };
        else if ((fix.state === "ready" || fix.state === "error") && cell.ranSource !== undefined && cell.ranSource !== fix.base) keep = null;
        else if ((fix.state === "fixed" || fix.state === "still") && cell.ranSource !== fix.patched) keep = null;
        if (keep !== fix) changed = true;
        if (keep) next[id] = keep;
      }
      return changed ? next : all;
    });
  }, [nb.cells, running]);

  // ------------------------------------------------------------ import / export
  const exportNotebook = useCallback(() => {
    const current = nbRef.current;
    const python = modeRef.current === "browser" ? kernel.current.python : undefined;
    const blob = new Blob([toIpynb(current, python)], { type: "application/x-ipynb+json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = current.name.endsWith(".ipynb") ? current.name : `${current.name}.ipynb`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [kernel]);

  const importFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const previous = nbRef.current;
          const imported = fromIpynb(String(reader.result), file.name);
          setNb(imported);
          counter.current = maxCount(imported);
          setSelected(imported.cells[0].id);
          setEditingText(new Set());
          setProblems({});
          setAnswers({});
          setFixes({});
          toast.show({
            tone: "success",
            title: `Opened ${imported.name}`,
            body: `${imported.cells.length} cell${imported.cells.length === 1 ? "" : "s"}. Outputs saved in the file are shown until you run the cells here.`,
            action: { label: "Undo", onClick: () => setNb(previous) },
          });
        } catch (e) {
          toast.show({ tone: "error", title: "Could not open that file", body: e instanceof Error ? e.message : "It is not a Jupyter notebook." });
        }
      };
      reader.readAsText(file);
    },
    [toast],
  );

  // ------------------------------------------------------------ keyboard (command mode)
  const pendingKey = useRef<{ id: string; key: string; at: number } | null>(null);
  /** A key pressed twice on the same cell (D D delete, I I stop, 0 0 restart). */
  const twice = (id: string, key: string) => {
    const last = pendingKey.current;
    if (last && last.id === id && last.key === key && Date.now() - last.at < 800) {
      pendingKey.current = null;
      return true;
    }
    pendingKey.current = { id, key, at: Date.now() };
    return false;
  };
  const onCellKey = useCallback(
    (e: ReactKeyboardEvent<HTMLElement>, cell: Cell) => {
      if (e.target !== e.currentTarget) return; // typing in the editor or a button
      const index = indexOf(cell.id);
      const cells = nbRef.current.cells;
      const key = e.key;
      if (key === "Enter" && e.shiftKey) {
        e.preventDefault();
        runCell(cell.id, "next");
      } else if (key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        runCell(cell.id, "stay");
      } else if (key === "Enter") {
        e.preventDefault();
        if (cell.type === "markdown") setEditingText((s) => new Set(s).add(cell.id));
        focusCell(cell.id, "end");
      } else if (key === "ArrowUp" || key === "k") {
        e.preventDefault();
        const prev = cells[index - 1];
        if (prev) {
          setSelected(prev.id);
          document.querySelector<HTMLElement>(`[data-cell-id="${prev.id}"]`)?.focus();
        }
      } else if (key === "ArrowDown" || key === "j") {
        e.preventDefault();
        const next = cells[index + 1];
        if (next) {
          setSelected(next.id);
          document.querySelector<HTMLElement>(`[data-cell-id="${next.id}"]`)?.focus();
        }
      } else if (key === "a") {
        e.preventDefault();
        insert(index);
      } else if (key === "b") {
        e.preventDefault();
        insert(index + 1);
      } else if (key === "m") {
        e.preventDefault();
        setType(cell.id, "markdown");
      } else if (key === "y") {
        e.preventDefault();
        setType(cell.id, "code");
      } else if (key === "d") {
        e.preventDefault();
        if (twice(cell.id, key)) remove(cell.id);
      } else if ((key === "i" || key === "0") && modeRef.current === "browser") {
        e.preventDefault();
        if (twice(cell.id, key)) {
          if (key === "i") interrupt();
          else void restartKernel();
        }
      }
    },
    [runCell, focusCell, insert, setType, remove, interrupt, restartKernel],
  );

  // ------------------------------------------------------------ render
  const editingTextRef = useRef(editingText);
  editingTextRef.current = editingText;
  const codeIndex = useMemo(() => {
    const map = new Map<string, number>();
    let n = 0;
    nb.cells.forEach((c) => c.type === "code" && map.set(c.id, ++n));
    return map;
  }, [nb.cells]);

  const handlers = useMemo(
    () => ({
      setSource,
      runCell,
      remove,
      move,
      setType,
      duplicate,
      onKey: onCellKey,
      select: (id: string) => setSelected(id),
      editText: (id: string) => setEditingText((s) => new Set(s).add(id)),
      escape: (id: string) => {
        setSelected(id);
        document.querySelector<HTMLElement>(`[data-cell-id="${id}"]`)?.focus();
      },
      edge: (id: string, direction: -1 | 1) => {
        const cells = nbRef.current.cells;
        const target = cells[indexOf(id) + direction];
        if (!target) return;
        if (target.type === "markdown" && !editingTextRef.current.has(target.id)) {
          setSelected(target.id);
          document.querySelector<HTMLElement>(`[data-cell-id="${target.id}"]`)?.focus();
        } else focusCell(target.id, direction === 1 ? "start" : "end");
      },
      register: (id: string, handle: CellEditorHandle | null) => {
        if (handle) editors.current.set(id, handle);
        else editors.current.delete(id);
      },
      ask: (cell: Cell) => void askSaarthi(cell),
      applyFix: (id: string, problem: LiveProblem) => problem.fix && editors.current.get(id)?.applyEdits(problem.fix.edits),
      fix: (cell: Cell) => void suggestCellFix(cell),
      applyCellFix,
      dismissFix,
    }),
    [setSource, runCell, remove, move, setType, duplicate, onCellKey, focusCell, askSaarthi, suggestCellFix, applyCellFix, dismissFix],
  );

  const codeCount = codeIndex.size;
  const runningIds = useMemo(() => new Set(running?.ids ?? []), [running]);

  const cellsPane = (
    <section className="k-panel flex h-full min-h-0 flex-col" aria-label="Notebook cells">
      <header className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line bg-raised px-2 py-1.5">
        <NotebookPen size={15} className="ml-1 text-brand-fg" aria-hidden />
        <input
          value={nb.name}
          onChange={(e) => setNb((current) => ({ ...current, name: e.target.value }))}
          onBlur={(e) => !e.target.value.trim() && setNb((current) => ({ ...current, name: "Untitled.ipynb" }))}
          aria-label="Notebook name"
          data-testid="nb-name"
          className="w-44 min-w-0 rounded border border-transparent bg-transparent px-1.5 py-0.5 font-mono text-xs font-semibold text-fg hover:border-line focus:border-brand focus:outline-none"
        />
        <select
          value={mode}
          onChange={(e) => switchMode(e.target.value as KernelMode)}
          disabled={!!running}
          aria-label="Kernel: where the cells run"
          title="Where the cells run"
          data-testid="nb-kernel-mode"
          className="rounded border border-line bg-surface px-1 py-0.5 text-[11px] text-fg hover:border-line-strong focus:border-brand focus:outline-none disabled:opacity-60"
        >
          <option value="browser">Python in this browser</option>
          <option value="sandbox">Server sandbox</option>
        </select>
        <KernelStatusChip mode={mode} status={kernelStatus} />
        <span className="mx-1 h-5 w-px bg-line" aria-hidden />
        <Button size="sm" variant="primary" onClick={runAll} disabled={!!running || codeCount === 0} data-testid="nb-run-all" title="Run all cells">
          <FastForward size={13} /> Run all
        </Button>
        <Button size="sm" variant="ghost" onClick={() => insert(indexOf(selected) + 1 || nbRef.current.cells.length)} data-testid="nb-add-code" title="Add a code cell below (B)">
          <Plus size={13} /> Code
        </Button>
        <Button size="sm" variant="ghost" onClick={() => insert(indexOf(selected) + 1 || nbRef.current.cells.length, "markdown")} data-testid="nb-add-text" title="Add a text (Markdown) cell below">
          <Plus size={13} /> Text
        </Button>
        {mode === "browser" && running && !running.console && (
          <Button size="sm" variant="ghost" onClick={interrupt} data-testid="nb-interrupt" title="Stop the running cell (I, I). Python in the browser stops by restarting, so the variables are cleared.">
            <Square size={12} className="text-danger-fg" /> Stop
          </Button>
        )}
        {mode === "browser" && (
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void restartKernel()}
              disabled={kernelStatus.state === "loading"}
              data-testid="nb-kernel-restart"
              title="Restart the kernel (0, 0): a fresh Python; the variables and uploaded files are cleared"
            >
              <RotateCcw size={13} /> Restart
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void restartKernel(true)} disabled={!!running || codeCount === 0} data-testid="nb-restart-run-all" title="Restart the kernel, then run every cell from the top">
              <FastForward size={13} /> Restart &amp; run all
            </Button>
          </>
        )}
        <Button size="sm" variant="ghost" onClick={clearOutputs} disabled={!!running} data-testid="nb-restart" title={mode === "browser" ? "Clear every output and the In [n] numbers (the kernel keeps its variables)" : "Restart: clear every output and the In [n] numbers"}>
          <Eraser size={13} /> Clear outputs
        </Button>
        <span className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()} data-testid="nb-import" title="Open a Jupyter notebook (.ipynb)">
            <Upload size={13} /> Open .ipynb
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".ipynb,application/json,application/x-ipynb+json"
            className="hidden"
            data-testid="nb-import-input"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) importFile(file);
              e.target.value = "";
            }}
          />
          <Button size="sm" variant="ghost" onClick={exportNotebook} data-testid="nb-export" title="Download as a Jupyter notebook (.ipynb): opens in Jupyter, VS Code and Colab">
            <Download size={13} /> .ipynb
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setTerminalOpen((o) => !o)}
            aria-pressed={terminalOpen}
            data-testid="nb-terminal-toggle"
            title="The notebook's terminal: run log, input and a Python console"
          >
            <SquareTerminal size={13} /> Terminal
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose} data-testid="nb-close" title="Back to the code editor" aria-label="Close the notebook">
            <X size={14} />
          </Button>
        </span>
      </header>
      {banner && (
        <div className="flex items-center gap-2 border-b border-danger/30 bg-danger/10 px-3 py-1.5 text-xs text-fg" role="alert" data-testid="nb-banner">
          <span className="min-w-0 flex-1">{banner}</span>
          <button type="button" className="text-muted hover:text-fg" onClick={() => setBanner(null)} aria-label="Dismiss">
            <X size={13} />
          </button>
        </div>
      )}
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto px-2 py-3 sm:px-4" data-testid="nb-cells">
        <ol className="mx-auto flex max-w-5xl flex-col gap-2.5">
          {nb.cells.map((cell) => (
            <CellRow
              key={cell.id}
              cell={cell}
              number={codeIndex.get(cell.id) ?? null}
              selected={cell.id === selected}
              editingText={editingText.has(cell.id)}
              state={runningIds.has(cell.id) ? "running" : "idle"}
              busy={!!running}
              problems={problems[cell.id] ?? EMPTY}
              theme={theme}
              fontSize={fontSize}
              saarthi={saarthi}
              canFix={canFix}
              browser={mode === "browser"}
              answer={answers[cell.id] ?? null}
              fix={fixes[cell.id] ?? null}
              h={handlers}
            />
          ))}
        </ol>
        <div className="mx-auto mt-3 flex max-w-5xl items-center justify-center gap-2 pb-6">
          <Button size="sm" variant="secondary" onClick={() => insert(nbRef.current.cells.length)} data-testid="nb-add-code-end">
            <Code2 size={13} /> Add code
          </Button>
          <Button size="sm" variant="secondary" onClick={() => insert(nbRef.current.cells.length, "markdown")} data-testid="nb-add-text-end">
            <Type size={13} /> Add text
          </Button>
        </div>
        <p className="mx-auto max-w-5xl pb-2 text-center text-[11px] text-faint">
          <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> run and go to the next cell · <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> run · <Kbd>Alt</Kbd>+<Kbd>Enter</Kbd> run and insert ·{" "}
          <Kbd>Esc</Kbd> then <Kbd>A</Kbd>/<Kbd>B</Kbd> add above/below, <Kbd>M</Kbd>/<Kbd>Y</Kbd> text/code, <Kbd>D</Kbd> <Kbd>D</Kbd> delete
          {mode === "browser" && (
            <>
              , <Kbd>I</Kbd> <Kbd>I</Kbd> stop, <Kbd>0</Kbd> <Kbd>0</Kbd> restart · <code className="font-mono">%pip install name</code> adds a package
            </>
          )}
        </p>
      </div>
    </section>
  );

  const useFile = useCallback(
    (name: string) => {
      const at = indexOf(selected) + 1 || nbRef.current.cells.length;
      insert(at, "code", snippetFor(name));
    },
    [insert, selected],
  );

  const terminal = (
    <NotebookTerminal
      log={log}
      busy={!!running}
      stdin={stdin}
      onStdin={setStdin}
      onConsole={runConsole}
      onClear={() => setLog([])}
      onClose={() => setTerminalOpen(false)}
      mode={mode}
      variables={variables}
      files={files}
      onUpload={uploadFiles}
      onDownload={downloadFile}
      onDelete={deleteFile}
      onRefreshFiles={refreshFiles}
      onUseFile={useFile}
    />
  );

  return (
    <div className="h-full min-h-0" data-testid="notebook" data-notebook data-running={running ? "true" : "false"}>
      {terminalOpen ? (
        <SplitPane orientation="vertical" storageKey="k.split.notebook" initial={0.68} min={0.3} max={0.88} label="Resize the notebook terminal" first={cellsPane} second={terminal} />
      ) : (
        cellsPane
      )}
    </div>
  );
}

const EMPTY: LiveProblem[] = [];

interface Handlers {
  setSource(id: string, source: string): void;
  runCell(id: string, mode: "next" | "stay" | "insert"): void;
  remove(id: string): void;
  move(id: string, by: -1 | 1): void;
  setType(id: string, type: CellType): void;
  duplicate(id: string): void;
  onKey(e: ReactKeyboardEvent<HTMLElement>, cell: Cell): void;
  select(id: string): void;
  editText(id: string): void;
  escape(id: string): void;
  edge(id: string, direction: -1 | 1): void;
  register(id: string, handle: CellEditorHandle | null): void;
  ask(cell: Cell): void;
  applyFix(id: string, problem: LiveProblem): void;
  /** Saarthi's patch for a cell's error. */
  fix(cell: Cell): void;
  applyCellFix(id: string): void;
  dismissFix(id: string): void;
}

interface RowProps {
  cell: Cell;
  /** Position among the code cells (1-based), null for text cells. */
  number: number | null;
  selected: boolean;
  editingText: boolean;
  state: "idle" | "running";
  busy: boolean;
  problems: LiveProblem[];
  theme: Theme;
  fontSize: number;
  saarthi: boolean;
  /** Saarthi may propose patches. */
  canFix: boolean;
  /** The browser kernel runs the cells (one at a time). */
  browser: boolean;
  answer: { state: "asking" | "done" | "error"; text: string } | null;
  fix: CellFix | null;
  h: Handlers;
}

const CellRow = memo(function CellRow({ cell, number, selected, editingText, state, busy, problems, theme, fontSize, saarthi, canFix, browser, answer, fix, h }: RowProps) {
  const code = cell.type === "code";
  const prompt = !code ? "" : state === "running" ? "[*]" : cell.count !== null ? `[${cell.count}]` : "[ ]";
  const stale = code && cell.output !== null && cell.ranSource !== undefined && cell.ranSource !== cell.source;
  const showEditor = code || editingText || !cell.source.trim();
  const register = useCallback((handle: CellEditorHandle | null) => h.register(cell.id, handle), [h, cell.id]);
  const firstFix = problems.find((p) => p.fix);
  return (
    <li
      className={`group relative rounded-lg border bg-surface transition-colors focus:outline-none ${
        selected ? "border-brand/55 shadow-[inset_3px_0_0_var(--cd-brand)]" : "border-line hover:border-line-strong"
      }`}
      data-testid="nb-cell"
      data-cell-id={cell.id}
      data-type={cell.type}
      data-state={state}
      data-selected={selected ? "true" : "false"}
      tabIndex={-1}
      onKeyDown={(e) => h.onKey(e, cell)}
      onMouseDown={() => h.select(cell.id)}
      aria-label={code ? `Code cell ${number}` : "Text cell"}
    >
      <div className="flex items-start gap-1.5 px-1.5 pt-1.5">
        <div className="flex w-12 shrink-0 flex-col items-end gap-1 pt-1.5">
          {code ? (
            <>
              <span className={`font-mono text-[11px] ${state === "running" ? "text-brand-fg" : "text-faint"}`} data-testid="nb-prompt">
                {prompt}
              </span>
              <button
                type="button"
                onClick={() => h.runCell(cell.id, "stay")}
                disabled={busy}
                className="grid h-6 w-6 place-items-center rounded-full text-muted transition-colors hover:bg-brand hover:text-on-brand disabled:opacity-40"
                title={browser ? "Run this cell (Ctrl+Enter) with the kernel's variables" : "Run this cell (Ctrl+Enter); the cells above run first"}
                aria-label={`Run code cell ${number}`}
                data-testid="nb-run-cell"
              >
                {state === "running" ? <Loader2 size={13} className="animate-spin" /> : <Play size={12} />}
              </button>
            </>
          ) : (
            <span className="font-mono text-[10px] uppercase tracking-wide text-faint">text</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          {showEditor ? (
            <div className={`overflow-hidden rounded-md border ${code ? "border-line bg-sunken" : "border-dashed border-line-strong"}`}>
              <CellEditor
                ref={register}
                cellId={cell.id}
                value={cell.source}
                language={code ? "python" : "markdown"}
                theme={theme}
                fontSize={fontSize - 1}
                problems={code ? problems : EMPTY}
                label={code ? `Code cell ${number}` : "Text cell (Markdown)"}
                onChange={(value) => h.setSource(cell.id, value)}
                onRun={(mode) => h.runCell(cell.id, mode)}
                onFocus={() => h.select(cell.id)}
                onEscape={() => h.escape(cell.id)}
                onEdge={(direction) => h.edge(cell.id, direction)}
              />
            </div>
          ) : (
            <div
              className="cursor-text rounded-md px-2 py-1"
              onDoubleClick={() => h.editText(cell.id)}
              title="Double-click to edit"
              data-testid="nb-markdown"
            >
              <Markdown text={cell.source} />
            </div>
          )}
          {code && firstFix && (
            <div className="mt-1 flex items-center gap-2 text-[11px] text-muted" data-testid="nb-live">
              <span className={`h-1.5 w-1.5 rounded-full ${firstFix.kind === "typo" ? "bg-warn" : "bg-danger"}`} aria-hidden />
              <span className="min-w-0 truncate">
                Line {firstFix.startLine}: {firstFix.message}
              </span>
              <button type="button" className="shrink-0 font-semibold text-brand-fg hover:underline" onClick={() => h.applyFix(cell.id, firstFix)} data-testid="nb-live-fix">
                {firstFix.fix!.label}
              </button>
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-col gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 data-[on=true]:opacity-100" data-on={selected}>
          <IconButton label="Move up" onClick={() => h.move(cell.id, -1)} testId="nb-move-up">
            <ChevronUp size={13} />
          </IconButton>
          <IconButton label="Move down" onClick={() => h.move(cell.id, 1)} testId="nb-move-down">
            <ChevronDown size={13} />
          </IconButton>
          <IconButton label={code ? "Make it a text cell (M)" : "Make it a code cell (Y)"} onClick={() => h.setType(cell.id, code ? "markdown" : "code")} testId="nb-toggle-type">
            {code ? <Type size={13} /> : <Code2 size={13} />}
          </IconButton>
          <IconButton label="Duplicate" onClick={() => h.duplicate(cell.id)} testId="nb-duplicate">
            <Copy size={13} />
          </IconButton>
          <IconButton label="Delete (D D)" onClick={() => h.remove(cell.id)} testId="nb-delete">
            <Trash2 size={13} />
          </IconButton>
        </div>
      </div>
      {code && cell.output && (
        <CellOutputView
          cell={cell}
          output={cell.output}
          stale={stale}
          saarthi={saarthi}
          canFix={canFix}
          answer={answer}
          fix={fix}
          onAsk={() => h.ask(cell)}
          onFix={() => h.fix(cell)}
          onApplyFix={() => h.applyCellFix(cell.id)}
          onDismissFix={() => h.dismissFix(cell.id)}
        />
      )}
      <div className="h-1.5" />
    </li>
  );
});

function IconButton({ label, onClick, testId, children }: { label: string; onClick(): void; testId: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      data-testid={testId}
      className="grid h-6 w-6 place-items-center rounded text-faint hover:bg-fg/8 hover:text-fg"
    >
      {children}
    </button>
  );
}

/** One rich output (a figure, a pandas table, Markdown), or its plain text. */
function RichOutput({ data, testId }: { data: MimeBundle; testId: string }) {
  const html = useMemo(() => (data["text/html"] ? safeHtml(data["text/html"]) : ""), [data]);
  if (data["image/png"]) {
    return (
      <img
        src={`data:image/png;base64,${data["image/png"]}`}
        alt={data["text/plain"] ?? "Figure"}
        className="h-auto max-w-full rounded border border-line bg-white"
        data-testid={testId}
        data-mime="image/png"
      />
    );
  }
  if (data["image/svg+xml"]) {
    return (
      <img
        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(data["image/svg+xml"])}`}
        alt={data["text/plain"] ?? "Figure"}
        className="h-auto max-w-full rounded border border-line bg-white"
        data-testid={testId}
        data-mime="image/svg+xml"
      />
    );
  }
  if (html) return <div className="k-nb-html max-w-full overflow-auto" dangerouslySetInnerHTML={{ __html: html }} data-testid={testId} data-mime="text/html" />;
  if (data["text/markdown"]) {
    return (
      <div data-testid={testId} data-mime="text/markdown">
        <Markdown text={data["text/markdown"]} />
      </div>
    );
  }
  return (
    <pre className="min-w-0 overflow-auto whitespace-pre-wrap break-words font-mono text-[12px] leading-relaxed text-fg" data-testid={testId} data-mime="text/plain">
      {data["text/plain"] ?? ""}
    </pre>
  );
}

const isRich = (data?: MimeBundle) => !!data && !!(data["image/png"] || data["image/svg+xml"] || data["text/html"] || data["text/markdown"]);

function FixView({ fix, onApply, onDismiss, onRetry }: { fix: CellFix; onApply(): void; onDismiss(): void; onRetry(): void }) {
  const changed = useMemo(() => (fix.patched ? changedLines(fix.base, fix.patched) : new Set<number>()), [fix.base, fix.patched]);
  if (fix.state === "asking") {
    return (
      <p className="flex items-center gap-1.5 text-[12px] text-ai-fg" data-testid="nb-fix" data-state="asking">
        <Loader2 size={12} className="animate-spin" /> Saarthi is writing a fix...
      </p>
    );
  }
  if (fix.state === "error") {
    return (
      <div className="flex flex-wrap items-center gap-2 text-[11.5px]" data-testid="nb-fix" data-state="error">
        <span className="text-danger-fg">{fix.message}</span>
        <button type="button" className="font-semibold text-ai-fg hover:underline" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }
  if (fix.state === "still") {
    return (
      <div className="flex flex-wrap items-center gap-2 text-[11.5px]" data-testid="nb-fix" data-state="still">
        <span className="text-warn-fg">Saarthi's fix ran, but the cell still has an error (above). Undo with Ctrl+Z, or ask again.</span>
        <button type="button" className="font-semibold text-ai-fg hover:underline" onClick={onRetry} data-testid="nb-fix-retry">
          Suggest another fix
        </button>
      </div>
    );
  }
  return (
    <div className="rounded border border-ai/35 bg-ai/8 px-2 py-1.5" data-testid="nb-fix" data-state={fix.state}>
      <p className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-ai-fg">
        <Wand2 size={11} aria-hidden /> Saarthi's fix · AI{fix.confidence ? `, ${fix.confidence} confidence` : ""} · not checked yet
      </p>
      {fix.summary && <p className="mb-1.5 text-[12px] text-fg">{fix.summary}</p>}
      <pre className="max-h-64 overflow-auto rounded bg-sunken py-1 font-mono text-[11.5px] leading-relaxed" data-testid="nb-fix-code">
        {(fix.patched ?? "").split("\n").map((line, i) => (
          <div key={i} className={`px-2 ${changed.has(i) ? "bg-brand/15 text-fg" : "text-muted"}`} data-changed={changed.has(i) ? "true" : undefined}>
            <span className="mr-2 select-none text-faint">{changed.has(i) ? "+" : " "}</span>
            {line || " "}
          </div>
        ))}
      </pre>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ai" onClick={onApply} disabled={fix.state === "applied"} data-testid="nb-fix-apply">
          {fix.state === "applied" ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
          {fix.state === "applied" ? "Running the fixed cell..." : "Apply and run"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDismiss} data-testid="nb-fix-dismiss">
          Dismiss
        </Button>
        <span className="text-[11px] text-faint">Ctrl+Z in the cell undoes it.</span>
      </div>
    </div>
  );
}

function CellOutputView({
  cell,
  output,
  stale,
  saarthi,
  canFix,
  answer,
  fix,
  onAsk,
  onFix,
  onApplyFix,
  onDismissFix,
}: {
  cell: Cell;
  output: CellOutput;
  stale: boolean;
  saarthi: boolean;
  canFix: boolean;
  answer: { state: "asking" | "done" | "error"; text: string } | null;
  fix: CellFix | null;
  onAsk(): void;
  onFix(): void;
  onApplyFix(): void;
  onDismissFix(): void;
}) {
  const error = output.error;
  const note = error ? (error.code ? noteFor(error.code, (error.category ?? "runtime") as Category) : noteFor(...codeOf(error.summary))) : null;
  const displays = output.displays ?? [];
  const richResult = isRich(output.resultData);
  const interrupted = error?.code === "NB_INTERRUPTED";
  const empty = !output.stdout && !output.stderr && output.result === null && !error && !output.note && displays.length === 0;
  return (
    <div className="ml-[3.6rem] mr-9 mt-1.5 flex flex-col gap-1.5 text-[12.5px]" data-testid="nb-output" data-stale={stale ? "true" : "false"}>
      {stale && (
        <span className="w-fit rounded bg-warn/15 px-1.5 py-px font-mono text-[10px] font-semibold uppercase tracking-wide text-warn-fg" data-testid="nb-stale">
          edited since this ran
        </span>
      )}
      {output.stdout && (
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words font-mono text-[12px] leading-relaxed text-fg" data-testid="nb-stdout">
          {output.stdout}
        </pre>
      )}
      {displays.map((data, i) => (
        <RichOutput key={i} data={data} testId="nb-display" />
      ))}
      {output.stderr && (
        <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded bg-warn/8 px-2 py-1 font-mono text-[12px] leading-relaxed text-warn-fg" data-testid="nb-stderr">
          {output.stderr}
        </pre>
      )}
      {output.result !== null && (
        <div className="flex items-start gap-2" data-testid="nb-result">
          <span className="shrink-0 pt-px font-mono text-[11px] text-danger-fg/80">Out[{cell.count ?? " "}]:</span>
          {richResult ? (
            <div className="min-w-0 flex-1">
              <RichOutput data={output.resultData!} testId="nb-result-rich" />
            </div>
          ) : (
            <pre className="min-w-0 flex-1 overflow-auto whitespace-pre-wrap break-words font-mono text-[12px] leading-relaxed text-fg">{output.result}</pre>
          )}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-danger/35 bg-danger/8 px-2.5 py-2" data-testid="nb-error">
          <p className="font-mono text-[12px] font-semibold text-danger-fg" data-testid="nb-error-summary">
            {error.line > 0 && <span className="mr-1.5 font-normal text-muted">line {error.line}</span>}
            {error.summary}
          </p>
          {error.traceback && (
            <details className="mt-1">
              <summary className="cursor-pointer text-[11px] text-muted hover:text-fg">Traceback</summary>
              <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap font-mono text-[11.5px] leading-relaxed text-fg/85" data-testid="nb-traceback">
                {error.traceback}
              </pre>
            </details>
          )}
          {note && (
            <div className="mt-2 border-t border-danger/20 pt-1.5 text-[12px] text-fg" data-testid="nb-note-quick">
              <p>
                <span className="mr-1 rounded bg-fg/8 px-1 font-mono text-[10px] font-semibold uppercase tracking-wide text-muted">Quick note</span>
                <span className="font-semibold">{note.title}.</span> {note.meaning}
              </p>
              <p className="mt-0.5 text-muted">{note.tip}</p>
            </div>
          )}
          {saarthi && canFix && !interrupted && (
            <div className="mt-2">
              {fix ? (
                <FixView fix={fix} onApply={onApplyFix} onDismiss={onDismissFix} onRetry={onFix} />
              ) : (
                <Button size="sm" variant="ai" onClick={onFix} data-testid="nb-fix-suggest" title="Saarthi proposes a change to this cell; you see it before it is applied">
                  <Wand2 size={12} /> Suggest a fix
                </Button>
              )}
            </div>
          )}
          {saarthi && (
            <div className="mt-2">
              {answer?.state === "done" ? (
                <div className="rounded border border-ai/35 bg-ai/8 px-2 py-1.5" data-testid="nb-saarthi-answer">
                  <p className="mb-1 font-mono text-[10px] font-semibold uppercase tracking-wide text-ai-fg">Saarthi · AI, check before trusting</p>
                  <Markdown text={answer.text} />
                </div>
              ) : (
                <Button size="sm" variant="ai" onClick={onAsk} disabled={answer?.state === "asking"} data-testid="nb-ask-saarthi">
                  {answer?.state === "asking" ? <Loader2 size={12} className="animate-spin" /> : null}
                  {answer?.state === "asking" ? "Saarthi is reading the cells..." : "Ask Saarthi why"}
                </Button>
              )}
              {answer?.state === "error" && <p className="mt-1 text-[11px] text-danger-fg">{answer.text}</p>}
            </div>
          )}
        </div>
      )}
      {fix?.state === "fixed" && !error && (
        <p className="flex items-center gap-1.5 text-[11.5px] text-brand-fg" data-testid="nb-fix-verdict" data-verdict="fixed">
          <Wand2 size={11} aria-hidden /> Saarthi's fix worked: the cell ran without an error.
          <button type="button" className="ml-1 text-faint hover:text-fg" onClick={onDismissFix} aria-label="Dismiss">
            <X size={11} />
          </button>
        </p>
      )}
      {output.note && (
        <p className="text-[11.5px] italic text-muted" data-testid="nb-note">
          {output.note}
        </p>
      )}
      {empty && <p className="text-[11px] text-faint">(no output)</p>}
    </div>
  );
}

const TONES: Record<NonNullable<LogEntry["lines"][number]["tone"]>, string> = {
  out: "text-fg",
  err: "text-warn-fg",
  result: "text-info-fg",
  ok: "text-brand-fg",
  bad: "text-danger-fg",
  muted: "text-faint",
};

/** Where the kernel is: starting, idle, busy, installing packages, or failed (with why). */
function KernelStatusChip({ mode, status }: { mode: KernelMode; status: KernelStatus }) {
  if (mode === "sandbox") {
    return (
      <span className="k-nb-kernel" title="Each run starts a fresh Python 3.12 in the sandbox and replays the code cells from the top" data-testid="nb-kernel-status" data-state="sandbox">
        <Cpu size={11} aria-hidden /> Python 3.12 · sandbox
      </span>
    );
  }
  const { state } = status;
  const label =
    state === "ready"
      ? "idle"
      : state === "busy"
        ? "busy"
        : state === "installing"
          ? `installing ${status.detail ?? "packages"}`
          : state === "loading"
            ? (status.detail ?? "starting")
            : state === "failed"
              ? "could not start"
              : "not started";
  const dot = state === "ready" ? "bg-brand" : state === "failed" ? "bg-danger" : state === "off" ? "bg-faint" : "animate-pulse bg-warn";
  const title =
    state === "failed"
      ? `Python could not start in this browser: ${status.error ?? "unknown error"}. Check the connection, or choose "Server sandbox".`
      : `Python ${status.python ?? ""} (Pyodide ${status.pyodide ?? "…"}) runs in this browser tab. Cells keep their variables until you restart.`;
  return (
    <span className="k-nb-kernel" role="status" title={title} data-testid="nb-kernel-status" data-state={state}>
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden />
      <span className="truncate">
        Python {status.python ?? "3"} · {label}
      </span>
    </span>
  );
}

type PanelTab = "terminal" | "variables" | "files";

function NotebookTerminal({
  log,
  busy,
  stdin,
  onStdin,
  onConsole,
  onClear,
  onClose,
  mode,
  variables,
  files,
  onUpload,
  onDownload,
  onDelete,
  onRefreshFiles,
  onUseFile,
}: {
  log: LogEntry[];
  busy: boolean;
  stdin: string;
  onStdin(value: string): void;
  onConsole(line: string): void;
  onClear(): void;
  onClose(): void;
  mode: KernelMode;
  variables: KernelVariable[];
  files: KernelFile[];
  onUpload(files: File[]): void;
  onDownload(name: string): void;
  onDelete(name: string): void;
  onRefreshFiles(): void;
  onUseFile(name: string): void;
}) {
  const [tab, setTab] = useState<PanelTab>(() => {
    const saved = load<string>("k.nb.tab", "terminal");
    return saved === "variables" || saved === "files" ? saved : "terminal";
  });
  useEffect(() => void save("k.nb.tab", tab), [tab]);
  useEffect(() => {
    if (tab === "files" && mode === "browser") onRefreshFiles();
  }, [tab, mode, onRefreshFiles]);
  const tabs: { id: PanelTab; label: string; icon: ReactNode; count?: number }[] = [
    { id: "terminal", label: "Terminal", icon: <SquareTerminal size={12} aria-hidden /> },
    { id: "variables", label: "Variables", icon: <Braces size={12} aria-hidden />, count: mode === "browser" ? variables.length : undefined },
    { id: "files", label: "Files", icon: <FileUp size={12} aria-hidden />, count: mode === "browser" ? files.length : undefined },
  ];
  return (
    <section className="k-panel flex h-full min-h-0 flex-col" aria-label="Notebook terminal" data-testid="nb-terminal">
      <header className="flex h-8 shrink-0 items-center gap-1 border-b border-line bg-raised px-2">
        <div role="tablist" aria-label="Notebook panels" className="flex items-center gap-0.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              data-testid={`nb-tab-${t.id}`}
              className={`flex h-6 items-center gap-1.5 rounded px-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] transition-colors ${
                tab === t.id ? "bg-fg/8 text-fg" : "text-faint hover:text-fg"
              }`}
            >
              {t.icon}
              {t.label}
              {t.count ? <span className="rounded bg-fg/10 px-1 text-[10px] font-normal tracking-normal text-muted">{t.count}</span> : null}
            </button>
          ))}
        </div>
        {busy && <Loader2 size={12} className="ml-1 animate-spin text-brand-fg" aria-label="Running" />}
        <span className="ml-auto flex items-center gap-1">
          {tab === "terminal" && (
            <Button size="sm" variant="ghost" onClick={onClear} data-testid="nb-terminal-clear" title="Clear the terminal">
              <Eraser size={12} /> Clear
            </Button>
          )}
          <button type="button" className="grid h-6 w-6 place-items-center rounded text-faint hover:bg-fg/8 hover:text-fg" onClick={onClose} aria-label="Hide the terminal">
            <X size={13} />
          </button>
        </span>
      </header>
      {tab === "terminal" && <TerminalTab log={log} busy={busy} stdin={stdin} onStdin={onStdin} onConsole={onConsole} mode={mode} />}
      {tab === "variables" && <VariablesTab mode={mode} variables={variables} />}
      {tab === "files" && (
        <FilesTab mode={mode} files={files} busy={busy} onUpload={onUpload} onDownload={onDownload} onDelete={onDelete} onUseFile={onUseFile} />
      )}
    </section>
  );
}

function TerminalTab({
  log,
  busy,
  stdin,
  onStdin,
  onConsole,
  mode,
}: {
  log: LogEntry[];
  busy: boolean;
  stdin: string;
  onStdin(value: string): void;
  onConsole(line: string): void;
  mode: KernelMode;
}) {
  const [line, setLine] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);
  // A block body: newer browsers return a Promise from scrollIntoView, and an effect must
  // return nothing or a clean-up function (React calls whatever it returns on the next run).
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [log]);
  const submit = () => {
    const text = line.trim();
    if (!text || busy) return;
    onConsole(text);
    setHistory((h) => [...h.slice(-50), text]);
    setCursor(null);
    setLine("");
  };
  return (
    <>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-y-auto bg-sunken px-3 py-2 font-mono text-[12px] leading-relaxed" data-testid="nb-log" aria-live="polite">
          {log.length === 0 && (
            <p className="text-faint">
              {mode === "browser"
                ? "Runs show their output here. Type Python below to try something with the kernel's variables."
                : "Runs show their output here. Type Python below to try something with the notebook's variables: it runs after all the cells."}
            </p>
          )}
          {log.map((entry) => (
            <div key={entry.id} className="mb-2" data-testid="nb-log-entry" data-kind={entry.kind}>
              <p className={entry.kind === "console" ? "text-brand-fg" : "text-muted"}>{entry.kind === "console" ? entry.title : `$ ${entry.title}`}</p>
              {entry.lines.map((l, i) => (
                <pre key={i} className={`whitespace-pre-wrap break-words ${TONES[l.tone ?? "out"]}`}>
                  {l.text}
                </pre>
              ))}
            </div>
          ))}
          <div ref={end} />
        </div>
        <label className="hidden w-56 shrink-0 flex-col gap-1 border-l border-line p-2 md:flex">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-faint">Input for input()</span>
          <textarea
            value={stdin}
            onChange={(e) => onStdin(e.target.value)}
            placeholder={"One line per input() call\ne.g. Asha"}
            spellCheck={false}
            className="min-h-0 flex-1 resize-none rounded border border-line bg-surface p-1.5 font-mono text-[12px] text-fg focus:border-brand focus:outline-none"
            data-testid="nb-stdin"
          />
        </label>
      </div>
      <form
        className="flex shrink-0 items-center gap-2 border-t border-line bg-surface px-3 py-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <span className="font-mono text-[12px] text-brand-fg" aria-hidden>
          &gt;&gt;&gt;
        </span>
        <input
          value={line}
          onChange={(e) => setLine(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp" && history.length) {
              e.preventDefault();
              const next = cursor === null ? history.length - 1 : Math.max(0, cursor - 1);
              setCursor(next);
              setLine(history[next]);
            } else if (e.key === "ArrowDown" && cursor !== null) {
              e.preventDefault();
              const next = cursor + 1;
              if (next >= history.length) {
                setCursor(null);
                setLine("");
              } else {
                setCursor(next);
                setLine(history[next]);
              }
            }
          }}
          placeholder="Python, with the notebook's variables (e.g. sum(marks))"
          spellCheck={false}
          aria-label="Python console"
          className="min-w-0 flex-1 bg-transparent font-mono text-[12.5px] text-fg placeholder:text-faint focus:outline-none"
          data-testid="nb-console-input"
        />
        <Button size="sm" variant="secondary" type="submit" disabled={busy || !line.trim()} data-testid="nb-console-run">
          <Play size={12} /> Run
        </Button>
      </form>
    </>
  );
}

function VariablesTab({ mode, variables }: { mode: KernelMode; variables: KernelVariable[] }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto bg-sunken" data-testid="nb-variables">
      {mode !== "browser" ? (
        <p className="p-3 text-[12px] text-faint">
          The sandbox starts a fresh Python for every run, so no variables stay between runs. Choose "Python in this browser" above to see the notebook's variables here.
        </p>
      ) : variables.length === 0 ? (
        <p className="p-3 text-[12px] text-faint">No variables yet. Run a cell: the names it defines show up here with their type, size and value.</p>
      ) : (
        <table className="w-full border-collapse text-left font-mono text-[12px]">
          <thead className="sticky top-0 bg-raised text-[10px] uppercase tracking-wide text-faint">
            <tr>
              <th className="px-3 py-1 font-semibold">Name</th>
              <th className="px-2 py-1 font-semibold">Type</th>
              <th className="px-2 py-1 font-semibold">Size</th>
              <th className="w-full px-2 py-1 font-semibold">Value</th>
            </tr>
          </thead>
          <tbody>
            {variables.map((v) => (
              <tr key={v.name} className="border-t border-line/60 align-top" data-testid="nb-variable" data-name={v.name}>
                <td className="whitespace-nowrap px-3 py-1 font-semibold text-fg">{v.name}</td>
                <td className="whitespace-nowrap px-2 py-1 text-info-fg">{v.type}</td>
                <td className="whitespace-nowrap px-2 py-1 text-muted">{v.size}</td>
                <td className="max-w-0 truncate px-2 py-1 text-muted" title={v.value}>
                  {v.value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function FilesTab({
  mode,
  files,
  busy,
  onUpload,
  onDownload,
  onDelete,
  onUseFile,
}: {
  mode: KernelMode;
  files: KernelFile[];
  busy: boolean;
  onUpload(files: File[]): void;
  onDownload(name: string): void;
  onDelete(name: string): void;
  onUseFile(name: string): void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  if (mode !== "browser") {
    return (
      <div className="min-h-0 flex-1 overflow-auto bg-sunken" data-testid="nb-files">
        <p className="p-3 text-[12px] text-faint">
          Files need the browser kernel: choose "Python in this browser" above, then upload data (CSV, JSON, images, text) and open it in a cell with open("name") or pandas.
        </p>
      </div>
    );
  }
  return (
    <div
      className={`flex min-h-0 flex-1 flex-col bg-sunken ${over ? "outline-2 -outline-offset-2 outline-dashed outline-brand" : ""}`}
      data-testid="nb-files"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onUpload(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-1.5">
        <Button size="sm" variant="secondary" onClick={() => input.current?.click()} disabled={busy} data-testid="nb-file-upload">
          <Upload size={12} /> Upload files
        </Button>
        <input
          ref={input}
          type="file"
          multiple
          className="hidden"
          data-testid="nb-file-input"
          onChange={(e) => {
            const chosen = Array.from(e.target.files ?? []);
            e.target.value = "";
            onUpload(chosen);
          }}
        />
        <span className="min-w-0 text-[11px] text-faint">
          Or drop files here. Cells open them by name; they stay until the kernel restarts or the page is closed.
        </span>
      </div>
      {files.length === 0 ? (
        <p className="p-3 text-[12px] text-faint">No files yet. Files a cell writes (for example df.to_csv("out.csv")) show up here too, ready to download.</p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {files.map((f) => (
            <li key={f.name} className="flex items-center gap-2 border-b border-line/60 px-3 py-1 font-mono text-[12px]" data-testid="nb-file" data-name={f.name}>
              <span className="min-w-0 flex-1 truncate text-fg" title={f.name}>
                {f.name}
              </span>
              <span className="shrink-0 text-[11px] text-faint">{formatBytes(f.size)}</span>
              <button type="button" className="shrink-0 text-[11px] font-semibold text-brand-fg hover:underline" onClick={() => onUseFile(f.name)} data-testid="nb-file-use">
                Use in a cell
              </button>
              <button
                type="button"
                className="grid h-6 w-6 shrink-0 place-items-center rounded text-faint hover:bg-fg/8 hover:text-fg"
                onClick={() => onDownload(f.name)}
                aria-label={`Download ${f.name}`}
                title="Download"
                data-testid="nb-file-download"
              >
                <Download size={12} />
              </button>
              <button
                type="button"
                className="grid h-6 w-6 shrink-0 place-items-center rounded text-faint hover:bg-danger/15 hover:text-danger-fg"
                onClick={() => onDelete(f.name)}
                aria-label={`Delete ${f.name}`}
                title="Delete"
                data-testid="nb-file-delete"
              >
                <Trash2 size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
