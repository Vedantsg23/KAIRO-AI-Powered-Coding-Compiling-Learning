import { BadgeCheck, CheckCircle2, Sparkles, Trophy, Wrench } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Small drawings of KAIRO's own screens (an editor tab, the terminal,
 * Saarthi's card, a badge, the pipeline, the preview, the notebook, the
 * problems list), drawn with the theme tokens. They hang on the wall behind
 * the entry page's hero and beside the numbered rows. Decorative: the same
 * facts are in the page's text, so callers hide them from screen readers.
 */
export type ScreenSpec =
  | { kind: "code"; file: string; chip?: { text: string; tone: "danger" | "brand" | "warn" }; lines: string[]; mark?: number; note?: { text: string; tone: "danger" | "brand" } }
  | { kind: "term"; title: string; lines: { text: string; tone?: "cmd" | "ok" | "bad" | "dim" }[]; exit: string; ok: boolean }
  | { kind: "saarthi"; title: string; text: string; action?: string }
  | { kind: "badge"; title: string; text: string; xp: string }
  | { kind: "pipeline"; failed?: boolean }
  | { kind: "preview" }
  | { kind: "notebook" }
  | { kind: "problems" };

const KEYWORDS = new Set(
  "int void return if else elif for while def print import from fn let mut const function class public static func package main println printf include SELECT FROM WHERE AS true false None in range struct use var new String System out await export useState echo do end puts".split(
    " ",
  ),
);

/** Minimal colouring: comments, strings, numbers, keywords. */
export function tint(line: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const token = /(\/\/.*|#include|#.*|--.*|"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`[^`]*`?|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/g;
  let last = 0;
  for (const match of line.matchAll(token)) {
    const [value] = match;
    const at = match.index ?? 0;
    if (at > last) parts.push(line.slice(last, at));
    let cls = "";
    if (value === "#include" || KEYWORDS.has(value)) cls = "font-semibold text-brand-fg";
    else if (/^(\/\/|#|--)/.test(value)) cls = "text-faint italic";
    else if (/^["'`]/.test(value)) cls = "text-accent-fg";
    else if (/^\d/.test(value)) cls = "text-info-fg";
    parts.push(
      <span key={at} className={cls || undefined}>
        {value}
      </span>,
    );
    last = at + value.length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts;
}

const CHIP = {
  danger: "border-danger/40 bg-danger/10 text-danger-fg",
  brand: "border-brand/40 bg-brand/10 text-brand-fg",
  warn: "border-warn/40 bg-warn/10 text-warn-fg",
};

function Bar({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="k-screen-bar">
      <span className="flex gap-1" aria-hidden>
        <span className="h-2 w-2 rounded-full bg-line-strong" />
        <span className="h-2 w-2 rounded-full bg-line-strong" />
        <span className="h-2 w-2 rounded-full bg-line-strong" />
      </span>
      <span className="min-w-0 truncate">{children}</span>
      {right && <span className="ml-auto shrink-0">{right}</span>}
    </div>
  );
}

function Pipeline({ failed = false }: { failed?: boolean }) {
  const stations = ["QUEUE", "COMPILE", "RUN", "RESULT"];
  return (
    <div className="k-screen">
      <Bar right={<span className={failed ? "text-danger-fg" : "text-brand-fg"}>{failed ? "BUILD · FAILED" : "BUILD · PASSED"}</span>}>pipeline</Bar>
      <div className="flex items-center gap-1.5 px-3 pb-2 pt-4">
        {stations.map((s, i) => {
          const status = failed && i === 1 ? "failed" : failed && i > 1 ? "skipped" : "done";
          return (
            <span key={s} className="contents">
              {i > 0 && <span className="k-link" data-state={status === "done" ? "done" : status === "failed" ? "failed" : undefined} />}
              <span className="cd-station" data-status={status}>
                {status === "done" ? <CheckCircle2 size={12} /> : <span className="font-mono text-[9px] font-bold">{i + 1}</span>}
              </span>
            </span>
          );
        })}
      </div>
      <div className="grid grid-cols-4 px-1 pb-3 text-center font-mono text-[8.5px] font-bold tracking-[0.12em] text-faint">
        {stations.map((s) => (
          <span key={s}>{s}</span>
        ))}
      </div>
    </div>
  );
}

/** One of KAIRO's screens, drawn small. */
export function Screen({ spec, className = "" }: { spec: ScreenSpec; className?: string }) {
  switch (spec.kind) {
    case "code":
      return (
        <div className={`k-screen ${className}`}>
          <Bar right={spec.chip && <span className={`rounded border px-1.5 py-px text-[8.5px] font-bold ${CHIP[spec.chip.tone]}`}>{spec.chip.text}</span>}>{spec.file}</Bar>
          <div className="k-screen-body">
            {spec.lines.map((line, i) => (
              <div key={i}>
                <span className="mr-3 inline-block w-4 select-none text-right text-faint">{i + 1}</span>
                <span className={spec.mark === i + 1 ? "underline decoration-danger decoration-wavy underline-offset-[3px]" : undefined}>{tint(line)}</span>
              </div>
            ))}
          </div>
          {spec.note && (
            <p className={`border-t border-line px-3 py-1.5 font-mono text-[10px] ${spec.note.tone === "danger" ? "text-danger-fg" : "text-brand-fg"}`}>{spec.note.text}</p>
          )}
        </div>
      );
    case "term":
      return (
        <div className={`k-screen ${className}`}>
          <Bar right={<span className={spec.ok ? "text-brand-fg" : "text-danger-fg"}>{spec.exit}</span>}>{spec.title}</Bar>
          <div className="k-screen-body bg-[var(--cd-terminal)]">
            {spec.lines.map((line, i) => (
              <div
                key={i}
                className={
                  line.tone === "cmd" ? "text-muted" : line.tone === "ok" ? "font-semibold text-brand-fg" : line.tone === "bad" ? "text-danger-fg" : line.tone === "dim" ? "text-faint" : ""
                }
              >
                {line.tone === "cmd" && <span className="text-brand-fg">$ </span>}
                {line.text}
              </div>
            ))}
          </div>
        </div>
      );
    case "saarthi":
      return (
        <div className={`k-screen cd-ai-border p-3.5 ${className}`}>
          <p className="k-label flex items-center gap-1.5 !text-[9.5px] !text-ai-fg">
            <Sparkles size={11} /> {spec.title}
          </p>
          <p className="mt-2 text-[12.5px] leading-snug text-fg">{spec.text}</p>
          {spec.action && (
            <span className="mt-3 inline-flex items-center gap-1 rounded bg-brand px-2 py-1 font-mono text-[10px] font-bold text-on-brand">
              <Wrench size={10} /> [ {spec.action} ]
            </span>
          )}
        </div>
      );
    case "badge":
      return (
        <div className={`k-screen flex items-center gap-3 p-3.5 ${className}`}>
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-accent/45 bg-accent/12 text-accent-fg">
            <Trophy size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="k-label block !text-[9px] !text-accent-fg">Badge unlocked</span>
            <span className="block truncate text-[13.5px] font-semibold text-fg">{spec.title}</span>
            <span className="block truncate text-[11px] text-muted">{spec.text}</span>
          </span>
          <span className="shrink-0 rounded-md bg-accent/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent-fg">{spec.xp}</span>
        </div>
      );
    case "pipeline":
      return <Pipeline failed={spec.failed} />;
    case "preview":
      return (
        <div className={`k-screen ${className}`}>
          <Bar right={<span className="text-brand-fg">LIVE</span>}>App.jsx · preview</Bar>
          <div className="flex flex-col gap-2.5 p-4">
            <p className="text-[15px] font-semibold tracking-tight text-fg">Study planner</p>
            <span className="inline-flex w-fit items-center rounded-md bg-brand px-2.5 py-1 text-[11.5px] font-semibold text-on-brand">Add task · 3 done</span>
            {["Revise pointers", "Finish lab 4", "Practise recursion"].map((t, i) => (
              <span key={t} className="flex items-center gap-2 text-[12px] text-muted">
                <span className={`h-3 w-3 rounded-[3px] border ${i < 2 ? "border-brand bg-brand" : "border-line-strong"}`} /> {t}
              </span>
            ))}
          </div>
        </div>
      );
    case "notebook":
      return (
        <div className={`k-screen ${className}`}>
          <Bar right={<span className="text-ai-fg">PYTHON 3</span>}>marks.ipynb</Bar>
          <div className="flex flex-col gap-2 p-3 font-mono text-[11px]">
            <div className="flex gap-2">
              <span className="w-12 shrink-0 text-right text-info-fg">In [1]:</span>
              <span className="min-w-0 truncate">{tint("marks = [78, 92, 85]")}</span>
            </div>
            <div className="flex gap-2">
              <span className="w-12 shrink-0 text-right text-info-fg">In [2]:</span>
              <span className="min-w-0 truncate">{tint("sum(marks) / len(marks)")}</span>
            </div>
            <div className="flex gap-2">
              <span className="w-12 shrink-0 text-right text-danger-fg">Out[2]:</span>
              <span className="text-fg">85.0</span>
            </div>
            <div className="flex gap-2">
              <span className="w-12 shrink-0 text-right text-info-fg">In [3]:</span>
              <span className="min-w-0 truncate underline decoration-danger decoration-wavy underline-offset-[3px]">print(avrage)</span>
            </div>
            <p className="ml-14 rounded border border-danger/35 bg-danger/[0.06] px-2 py-1 text-[10px] text-danger-fg">NameError · did you mean 'average'?</p>
          </div>
        </div>
      );
    case "problems":
      return (
        <div className={`k-screen ${className}`}>
          <Bar right={<span className="text-danger-fg">2 · 1</span>}>PROBLEMS</Bar>
          <div className="flex flex-col font-mono text-[10.5px]">
            {[
              ["E", "bg-danger", "expected ';' before 'printf'", "main.c:3:5"],
              ["E", "bg-danger", "'totl' undeclared", "main.c:7:12"],
              ["W", "bg-warn", "unused variable 'i'", "main.c:5:9"],
            ].map(([sev, bg, msg, loc]) => (
              <div key={loc} className="flex items-center gap-2 border-b border-line px-3 py-2 last:border-b-0">
                <span className={`rounded px-1 text-[9px] font-bold text-white ${bg}`}>{sev}</span>
                <span className="min-w-0 flex-1 truncate text-fg">{msg}</span>
                <span className="shrink-0 text-faint">{loc}</span>
              </div>
            ))}
          </div>
        </div>
      );
  }
}

/** The wall behind the hero: four columns of screens. */
export const WALL: ScreenSpec[][] = [
  [
    { kind: "code", file: "main.py", chip: { text: "E · SYNTAX", tone: "danger" }, lines: ["def grade(score):", "    if score >= 90", "        return 'A'", "    return 'B'"], mark: 2, note: { text: "Expected ':' at 2:19", tone: "danger" } },
    { kind: "badge", title: "First Build", text: "Your first program compiled and ran.", xp: "+32 XP" },
    { kind: "term", title: "terminal · C", lines: [{ text: "gcc -std=gnu17 -o main main.c", tone: "cmd" }, { text: "./main", tone: "cmd" }, { text: "Total: 400" }, { text: "time 0.018 s", tone: "dim" }], exit: "EXIT 0", ok: true },
    { kind: "code", file: "Main.java", chip: { text: "READY", tone: "brand" }, lines: ["public class Main {", "  public static void main(String[] a) {", '    System.out.println("Build OK");', "  }", "}"] },
  ],
  [
    { kind: "pipeline" },
    { kind: "saarthi", title: "Saarthi · why", text: "In C every statement ends with ';'. Line 2 never ends, so the compiler reads on into printf.", action: "ADD ;" },
    { kind: "code", file: "main.rs", lines: ["fn main() {", "    let steps = [1, 2, 3];", '    println!("{} steps", steps.len());', "}"], note: { text: "rustc · exit 0", tone: "brand" } },
    { kind: "problems" },
  ],
  [
    { kind: "notebook" },
    { kind: "code", file: "main.go", lines: ["package main", "", 'import "fmt"', "", "func main() {", '    fmt.Println("hello, KAIRO")', "}"] },
    { kind: "pipeline", failed: true },
    { kind: "saarthi", title: "Saarthi · concept", text: "A for loop repeats a block. Here it runs 5 times: i is 0, 1, 2, 3 and 4." },
  ],
  [
    { kind: "preview" },
    { kind: "term", title: "terminal · Python", lines: [{ text: "python3 main.py", tone: "cmd" }, { text: "Your name: Asha" }, { text: "Namaste, Asha!" }], exit: "EXIT 0", ok: true },
    { kind: "code", file: "query.sql", lines: ["SELECT name, marks", "FROM students", "WHERE marks > 80;"], chip: { text: "READY", tone: "brand" } },
    { kind: "term", title: "terminal · C++", lines: [{ text: "./main", tone: "cmd" }, { text: "Segmentation fault", tone: "bad" }, { text: "at main.cpp:14 · arr[5]", tone: "dim" }], exit: "SIGSEGV", ok: false },
  ],
];

/** A verified-run strip, for the numbered rows. */
export function VerifiedStrip() {
  return (
    <div className="flex flex-col gap-2">
      <span className="inline-flex w-fit items-center gap-2 rounded-md border border-brand/50 bg-brand/10 px-3 py-2 font-mono text-[11.5px] font-bold uppercase tracking-wider text-brand-fg">
        <CheckCircle2 size={15} /> Verified by a real run
      </span>
      <span className="inline-flex w-fit items-center gap-2 rounded-md border border-accent/50 bg-accent/10 px-3 py-2 text-[12.5px] font-semibold text-fg">
        <BadgeCheck size={15} className="text-accent-fg" /> Badge unlocked: Verified Fix
      </span>
    </div>
  );
}
