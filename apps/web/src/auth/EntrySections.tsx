import { ArrowLeft, ArrowRight, ArrowUpRight, Minus, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useFx } from "../fx/context";
import { Counter, Marquee, Reveal, ScrubText } from "../fx/scroll";
import { SplitText } from "../fx/text";
import { LANGUAGE_BADGE, LANGUAGE_NAMES, VERIFIED_LANGUAGES } from "../layout/LanguagePicker";
import { LIVE_LANGUAGES } from "../live/support";
import { SaarthiMascot, type MascotMood } from "../mascot/SaarthiMascot";
import { CodeTypewriter } from "./CodeTypewriter";
import { Roll } from "../ui/primitives";
import { Screen, VerifiedStrip, type ScreenSpec } from "./Screens";

/* The entry page's sections, in the editorial style of the redesign (styles/entry.css). */

export const REPO_URL = "https://github.com/Vedantsg23/KAIRO-AI-Powered-Coding-Compiling-Learning";

/** A section head: a hairline, "(02) Languages" on the left, a note on the right. */
export function SectionHead({ index, label, meta }: { index: string; label: string; meta: string }) {
  return (
    <div className="k-sechead">
      <p>
        <span className="k-sechead-index">({index})</span>
        {label}
      </p>
      <p className="k-sechead-meta">{meta}</p>
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

/* --------------------------------------------------------------- start */

/** Morrow's annotated rows: (Guest), (+Account), (=Ready). */
export function StartNotes({ languages }: { languages: number }) {
  const rows: { tag: string; body: ReactNode }[] = [
    { tag: "(Guest)", body: "A name, an emblem and how much you have coded. Your code, badges and streaks stay in this browser." },
    { tag: "(+Account)", body: "Google, GitHub, Microsoft, a phone number or email: your code, progress and badges on every device." },
    {
      tag: "(=Ready)",
      body: (
        <dl className="flex flex-col">
          {[
            ["Install needed", "None"],
            ["Sign-up needed", "Optional"],
            ["Languages ready", String(languages)],
          ].map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 first:pt-0">
              <dt className="text-[14.5px] font-medium text-fg">{k}</dt>
              <dd className="font-mono text-[13px] tabular-nums text-muted">{v}</dd>
            </div>
          ))}
        </dl>
      ),
    },
  ];
  return (
    <div className="flex flex-col gap-9 lg:mt-2">
      {rows.map((row, i) => (
        <Reveal key={row.tag} delay={i * 90} className="grid gap-2 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-8">
          <p className="text-[14.5px] font-medium text-fg">{row.tag}</p>
          <div className="max-w-md text-[14.5px] leading-relaxed text-muted">{row.body}</div>
        </Reveal>
      ))}
    </div>
  );
}

/* ----------------------------------------------------------- languages */

export function LanguageBand({ ids, scroller }: { ids: string[]; scroller: () => HTMLElement | null }) {
  const half = Math.ceil(ids.length / 2);
  const tile = (id: string) => (
    <span className="k-langtile">
      <span className="flex items-center justify-between">
        <span className="k-langtile-badge">{LANGUAGE_BADGE[id] ?? id}</span>
        {LIVE_LANGUAGES.has(id) && (
          <span className="flex items-center gap-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-brand-fg">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" /> live check
          </span>
        )}
      </span>
      <b>{LANGUAGE_NAMES[id] ?? id}</b>
    </span>
  );
  return (
    <section aria-label={`Languages: ${ids.map((id) => LANGUAGE_NAMES[id] ?? id).join(", ")}`} className="flex flex-col gap-4">
      <Marquee scroller={scroller} speed={0.45} items={ids.slice(0, half).map(tile)} />
      <Marquee scroller={scroller} speed={0.45} reverse items={ids.slice(half).map(tile)} />
    </section>
  );
}

/** Morrow's "In numbers": a big figure that counts up, a hairline, a label and a line about it. */
export function Numbers({ stats }: { stats: { value: number; label: string; body: string }[] }) {
  return (
    <ul className="mt-12 grid gap-x-14 gap-y-16 sm:grid-cols-2">
      {stats.map((s, i) => (
        <Reveal as="li" key={s.label} delay={(i % 2) * 110} className="k-tick pt-7">
          <Counter value={s.value} className="block text-[clamp(4.5rem,9.5vw,9rem)] font-medium leading-[0.84] tracking-[-0.065em] text-fg" />
          <p className="mt-6 border-t border-line pt-3.5 text-[15px] font-semibold text-fg">{s.label}</p>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">{s.body}</p>
        </Reveal>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------ numbered rows */

const SERVICES: { title: string; kicker: string; body: string; art: ScreenSpec | "verified" }[] = [
  {
    title: "Real compilers",
    kicker: `${VERIFIED_LANGUAGES.length} toolchains, one sandbox`,
    body: "GCC, javac, CPython, rustc, .NET and more. Every step runs in a fresh sandbox with no network, a read-only system and strict time, memory and output limits.",
    art: {
      kind: "term",
      title: "terminal · C",
      lines: [{ text: "gcc -std=gnu17 -Wall -o main main.c", tone: "cmd" }, { text: "./main", tone: "cmd" }, { text: "Total: 400" }, { text: "Process exit: 0 · time 0.018 s", tone: "ok" }],
      exit: "EXIT 0",
      ok: true,
    },
  },
  {
    title: "Live analyzer",
    kicker: "Slips caught while you type",
    body: "A Tree-sitter parser re-reads your file 150 ms after you pause, names the concept you are working on and offers rule-based quick fixes. It never contacts the server.",
    art: { kind: "code", file: "main.py", chip: { text: "E · SYNTAX", tone: "danger" }, lines: ["for i in range(5)", "    print(i)"], mark: 1, note: { text: "Expected ':' at 1:18 · quick fix: ADD :", tone: "danger" } },
  },
  {
    title: "Saarthi explains",
    kicker: "An AI guide grounded in your run",
    body: "Saarthi explains an error from your run's real evidence and proposes the smallest fix as a diff. Nothing changes until you press Apply, and a real run decides whether it worked.",
    art: "verified",
  },
  {
    title: "Learn by doing",
    kicker: "Progress you can see",
    body: "XP, levels, badges and a daily streak; a Python notebook with its own terminal; HTML, CSS and React in a live preview.",
    art: { kind: "badge", title: "Bug Squasher", text: "Fixed an error and ran the code cleanly.", xp: "+10 XP" },
  },
];

export function Services() {
  return (
    <ol className="mt-16 border-b border-line">
      {SERVICES.map((s, i) => (
        <Reveal as="li" key={s.title} className="k-service">
          <p className="k-service-num" aria-hidden>
            {pad(i + 1)}
          </p>
          <div className="k-service-art max-w-[26rem]" aria-hidden>
            {s.art === "verified" ? (
              <div className="flex flex-col gap-3">
                <Screen spec={{ kind: "saarthi", title: "Saarthi · fix", text: "Line 2 needs a ';'. Here is the smallest change; apply it and I'll run it again.", action: "APPLY" }} />
                <VerifiedStrip />
              </div>
            ) : (
              <Screen spec={s.art} />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-[clamp(2rem,3.3vw,3.1rem)] font-medium leading-none tracking-[-0.045em] text-fg">
              <span className="sr-only">{pad(i + 1)}. </span>
              {s.title}
            </h3>
            <p className="mt-7 text-[15px] font-semibold text-fg">{s.kicker}</p>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">{s.body}</p>
          </div>
        </Reveal>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------- rail of cards */

const TOOLS: { title: string; points: string[] }[] = [
  { title: "Python notebook", points: ["Cells with In and Out", "Errors under the cell that failed", "Import and export .ipynb", "Its own terminal and >>> console"] },
  { title: "Live web preview", points: ["HTML, CSS and React", "Updates as you type", "A sandboxed page", "The page's console below it"] },
  { title: "Extensions", points: ["Emmet and the Vim keymap", "Prettier and sandbox formatters", "Error Lens and Complexity Lens", "Saarthi Autocomplete"] },
  { title: "Command palette", points: ["Ctrl+K for every action", "Run any example", "Every language in one search", ":42 goes to line 42"] },
  { title: "Profiles and badges", points: ["XP, levels and streaks", "A language matrix that lights up", "Kept with your account"] },
  { title: "An installable app", points: ["Chrome, Edge and Android", "iPhone and iPad via Add to Home Screen", "Opens full screen"] },
];

export function ToolRail() {
  const { motion } = useFx();
  const rail = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const step = () => {
    const first = rail.current?.firstElementChild as HTMLElement | null;
    return first ? first.offsetWidth + 16 : 320;
  };
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setIndex(Math.min(TOOLS.length - 1, Math.round(el.scrollLeft / step())));
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", onScroll);
    };
  }, []);
  const go = (delta: number) => rail.current?.scrollBy({ left: delta * step(), behavior: motion ? "smooth" : "auto" });
  return (
    <div className="mt-14">
      <div
        ref={rail}
        className="k-rail"
        tabIndex={0}
        role="region"
        aria-label="Tools inside the workspace (scrolls sideways)"
      >
        {TOOLS.map((t, i) => (
          <article key={t.title} className={`k-toolcard ${i === 0 ? "k-toolcard-lead" : ""}`}>
            <span className="k-toolcard-go" aria-hidden>
              <ArrowUpRight size={17} />
            </span>
            <p className={`font-mono text-[11px] font-semibold tracking-[0.1em] ${i === 0 ? "" : "text-faint"}`}>{pad(i + 1)}</p>
            <h3 className={`text-[1.9rem] font-medium leading-[1.02] tracking-[-0.04em] ${i === 0 ? "" : "text-fg"}`}>{t.title}</h3>
            <ul className={`flex flex-col gap-1.5 text-[13.5px] ${i === 0 ? "" : "text-muted"}`}>
              {t.points.map((p) => (
                <li key={p} className="flex items-center gap-2.5">
                  <span className={`h-1 w-1 shrink-0 rounded-full ${i === 0 ? "bg-on-brand" : "bg-brand"}`} aria-hidden />
                  {p}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      <div className="mx-auto mt-8 flex max-w-[1320px] items-center gap-2 px-4 sm:px-6">
        <button type="button" className="k-square" onClick={() => go(-1)} aria-label="Previous tool" disabled={index === 0}>
          <ArrowLeft size={17} />
        </button>
        <button type="button" className="k-square" onClick={() => go(1)} aria-label="Next tool" disabled={index >= TOOLS.length - 1}>
          <ArrowRight size={17} />
        </button>
        <span className="ml-3 font-mono text-[12px] tabular-nums text-faint" aria-live="polite">
          <b className="font-semibold text-fg">{pad(index + 1)}</b> / {pad(TOOLS.length)}
        </span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------- Saarthi's voice */

const VOICES: { text: string; where: string; mood: MascotMood }[] = [
  {
    text: "Line 2 never ends: it's missing a ';'. In C every statement ends with one, so the compiler read straight on into printf and got confused.",
    where: "main.c · C_MISSING_SEMICOLON",
    mood: "explaining",
  },
  {
    text: "The loop runs while i <= 5, but the array has five slots, 0 to 4. Reading arr[5] touches memory that isn't yours, so the program crashed.",
    where: "main.cpp · segmentation fault",
    mood: "concerned",
  },
  {
    text: "The 'if' line needs a ':' at the end, and the lines under it must be indented. That's how Python knows which lines belong to the 'if'.",
    where: "main.py · expected ':'",
    mood: "suggesting",
  },
  {
    text: "Exit 0! The patched program ran and finished without errors, so this fix counts as verified, by a real run, not by me.",
    where: "main.c · verified fix",
    mood: "happy",
  },
];

export function SaarthiVoices() {
  const [i, setI] = useState(0);
  const voice = VOICES[i];
  const move = (d: number) => setI((n) => (n + d + VOICES.length) % VOICES.length);
  return (
    <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,0.38fr)_minmax(0,1fr)] lg:gap-16">
      <div className="flex flex-col items-start">
        <div className="grid aspect-[4/5] w-44 place-items-center rounded-xl bg-raised shadow-[inset_0_0_0_1px_var(--cd-line)] sm:w-52" aria-hidden>
          <SaarthiMascot size={150} mood={voice.mood} />
        </div>
        <p className="mt-4 text-[15px] font-semibold text-fg">Saarthi</p>
        <p className="text-[13px] text-faint">AI guide · सारथी, the charioteer</p>
        <div className="mt-8 flex items-center gap-2">
          <button type="button" className="k-square" onClick={() => move(-1)} aria-label="Previous explanation">
            <ArrowLeft size={17} />
          </button>
          <button type="button" className="k-square" onClick={() => move(1)} aria-label="Next explanation">
            <ArrowRight size={17} />
          </button>
          <span className="ml-3 font-mono text-[12px] tabular-nums text-faint">
            <b className="font-semibold text-fg">{pad(i + 1)}</b> / {pad(VOICES.length)}
          </span>
        </div>
      </div>
      <figure aria-live="polite">
        <blockquote key={i} className="k-quote k-indent k-tour-step text-fg">
          “{voice.text}”
        </blockquote>
        <figcaption className="mt-7 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">{voice.where}</figcaption>
      </figure>
    </div>
  );
}

/* ------------------------------------------------------------ the FAQ */

const FAQ: { q: string; a: string }[] = [
  {
    q: "Do I need to sign up or install anything?",
    a: "No. Continue as a guest and your code, badges and streaks stay in this browser. Create an account to keep them on every device. KAIRO can also be installed as an app on a computer or phone.",
  },
  {
    q: "Where does my code run?",
    a: "Never inside the API. Each run goes to an isolated runner that starts a fresh sandbox (a Docker container, or a Vercel Sandbox micro-VM on the live site) with no network, a read-only system and strict time, memory and output limits.",
  },
  {
    q: "Which languages can I use?",
    a: `${VERIFIED_LANGUAGES.length} languages with their real toolchains, from C, C++, Java and Python to Rust, Go, Haskell, F#, SQL, Assembly, Verilog, VHDL and COBOL, plus HTML, CSS and React in a live preview and a Jupyter-style Python notebook whose kernel runs in your browser.`,
  },
  {
    q: "What does Saarthi do, and can it be wrong?",
    a: "Saarthi explains a problem from your run's source, diagnostics and output, and suggests the smallest fix as a diff. It can be wrong, so nothing changes until you press Apply, and a real run of the patched code, not the AI, decides whether the fix worked.",
  },
  {
    q: "Does KAIRO work without the AI?",
    a: "Yes. The editor, the live analyzer and its quick fixes, compiling and running all work without an AI provider, and every problem still comes with a plain-language note.",
  },
  {
    q: "Is KAIRO open source?",
    a: "Yes, under the MIT license. It is the final-year project of Group 04, Department of Computer Engineering, DYPCOEI Varale (2026-27).",
  },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  const id = useId().replace(/:/g, "");
  return (
    <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
      <div>
        <SplitText as="h2" observe by="letter" stagger={22} className="k-title text-fg" parts={["Questions,", { br: true }, { text: "answered.", className: "text-faint" }]} />
        <p className="k-lede mt-6 max-w-sm">Short answers about accounts, the sandbox, the languages and Saarthi. The rest is in the documentation.</p>
        <a href={REPO_URL} target="_blank" rel="noreferrer" className="k-arrowlink mt-8" data-cursor="OPEN">
          <Roll text="Read the docs on GitHub" />
          <ArrowUpRight size={16} />
        </a>
      </div>
      <ul className="border-t border-line">
        {FAQ.map((f, i) => {
          const expanded = open === i;
          return (
            <li key={f.q} className="k-faq-item">
              <h3>
                <button
                  type="button"
                  id={`${id}-q${i}`}
                  aria-expanded={expanded}
                  aria-controls={`${id}-a${i}`}
                  onClick={() => setOpen(expanded ? null : i)}
                  className="flex w-full items-center justify-between gap-6 py-6 text-left text-[clamp(1.05rem,1.45vw,1.3rem)] font-medium tracking-[-0.015em] text-fg"
                >
                  {f.q}
                  <span className="k-faq-toggle" aria-hidden>
                    {expanded ? <Minus size={17} /> : <Plus size={17} />}
                  </span>
                </button>
              </h3>
              <div id={`${id}-a${i}`} role="region" aria-labelledby={`${id}-q${i}`} hidden={!expanded} className="k-faq-panel">
                <p className="max-w-2xl pb-7 pr-14 text-[15px] leading-relaxed text-muted">{f.a}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* --------------------------------------------------------- CTA and demo */

export function CtaBand({ scroller, languages, onStart }: { scroller: () => HTMLElement | null; languages: number; onStart(): void }) {
  const { motion } = useFx();
  return (
    <div className="k-cta py-14 sm:py-20">
      <Marquee
        scroller={scroller}
        speed={0.7}
        className="k-giant-band text-fg"
        items={["Code. Compile. Learn.", "Your first run is a click away"].map((t) => (
          <>
            <span>{t}</span>
            <span className="text-[0.32em] text-brand">✦</span>
          </>
        ))}
      />
      <div className="mx-auto mt-12 grid max-w-[1120px] items-center gap-10 px-5 sm:px-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14">
        <Reveal from="left">
          <ScrubText
            scroller={scroller}
            as="p"
            className="k-quote text-fg"
            parts={[`One editor, ${languages} toolchains.`, { text: " Every run goes queue, compile, run, result, with problems pinned to the exact line.", className: "text-faint" }]}
          />
          <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4">
            <button type="button" onClick={onStart} className="k-pill k-pill-brand" data-magnetic="0.3" data-cursor="START" data-testid="cta-start">
              <span className="k-pill-dot" />
              <Roll text="Start coding" />
              <span className="k-pill-go">
                <ArrowRight size={15} />
              </span>
            </button>
            <p className="text-xs text-faint">
              <span className="font-semibold text-ai-fg">Saarthi (सारथी)</span> is the charioteer who guides the way.
            </p>
          </div>
        </Reveal>
        <Reveal from="right" delay={120}>
          <CodeTypewriter motion={motion} />
        </Reveal>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ footer */

export function EntryFooter({ links, onNav, onStart }: { links: [string, string][]; onNav(id: string): void; onStart(): void }) {
  return (
    <footer className="k-footer k-tone-dark mt-28">
      <div className="mx-auto max-w-[1320px] px-4 pt-16 sm:px-6 md:pt-44">
        <div className="grid gap-12 border-t border-line pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.55fr)] lg:gap-20">
          <div>
            <p className="text-[clamp(2.1rem,4.2vw,3.9rem)] font-medium leading-[1.02] tracking-[-0.045em] text-fg">
              <span className="text-faint">Ready when you are.</span>
              <br />
              Start coding with KAIRO.
            </p>
            <div className="mt-9 flex flex-wrap gap-x-10 gap-y-5">
              <button type="button" onClick={onStart} className="k-arrowlink" data-cursor="START">
                <Roll text="Launch your workspace" />
                <ArrowUpRight size={16} />
              </button>
              <a href={REPO_URL} target="_blank" rel="noreferrer" className="k-arrowlink" data-cursor="OPEN">
                <Roll text="Source on GitHub" />
                <ArrowUpRight size={16} />
              </a>
            </div>
          </div>
          <nav aria-label="Sections of this page" className="k-footnav">
            {links.map(([label, id], i) => (
              <button key={id} type="button" onClick={() => onNav(id)}>
                <span>{label}</span>
                <span className="k-sup">{pad(i + 1)}</span>
              </button>
            ))}
          </nav>
        </div>
        <div className="mt-16 flex flex-wrap justify-between gap-x-8 gap-y-2 border-t border-line pt-4 font-mono text-[10.5px] uppercase tracking-[0.14em] text-faint sm:mt-24">
          <span>KAIRO · AI-powered coding. Compiling. Learning.</span>
          <span>Code stays in this browser until you press Run</span>
          <span>© 2026 · Group 04 · DYPCOEI Varale · MIT</span>
        </div>
        <p className="k-wordmark -ml-[0.05em] pt-6 text-fg" aria-hidden>
          KA<span className="text-brand">I</span>RO
        </p>
      </div>
    </footer>
  );
}
