import { ArrowRight, Moon, Sun, TerminalSquare } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { SceneCanvas, type Scene } from "../fx/SceneCanvas";
import { useFx } from "../fx/context";
import { CustomCursor } from "../fx/CustomCursor";
import { Reveal, ScrubText, useScrollProgress } from "../fx/scroll";
import { SplitText } from "../fx/text";
import { LANGUAGE_BADGE, VERIFIED_LANGUAGES } from "../layout/LanguagePicker";
import { KairoLogo } from "../layout/Logo";
import { useMediaQuery, type Theme } from "../lib/hooks";
import { LIVE_LANGUAGES } from "../live/support";
import { useSaarthiHello } from "../mascot/SaarthiHello";
import type { MascotMood } from "../mascot/SaarthiMascot";
import { exampleCount } from "../onboarding/examples";
import { BADGES } from "../profile/achievements";
import { Avatar } from "../profile/Avatar";
import { AVATARS, cleanName, EXPERIENCE, newGuest, recentGuests, type AvatarId, type Experience, type Profile } from "../profile/profile";
import { Roll } from "../ui/primitives";
import { AccountPanel } from "./AccountPanel";
import { SaarthiFlight } from "./SaarthiFlight";
import { EntryHero } from "./EntryHero";
import { CtaBand, EntryFooter, Faq, LanguageBand, Numbers, SaarthiVoices, SectionHead, Services, StartNotes, ToolRail } from "./EntrySections";
import { PipelineTour } from "./PipelineTour";
import { Playground } from "./Playground";
import { InstallButton, useInstall } from "../pwa/install";

const START_WITH = ["c", "python", "java", "javascript", "cpp", "go"];

/**
 * The page's chapters. As you scroll, the chapter in the middle of the screen
 * picks the scene drawn behind the page. The page itself keeps the chosen
 * theme all the way down (it used to cross-fade every colour on the page
 * between dark and light at some chapters, which made scrolling stutter).
 */
const CHAPTERS: Record<string, { scene: Scene }> = {
  hero: { scene: "none" },
  flight: { scene: "none" },
  start: { scene: "none" },
  languages: { scene: "stars" },
  pipeline: { scene: "grid" },
  features: { scene: "waves" },
  tools: { scene: "waves" },
  try: { scene: "waves" },
  saarthi: { scene: "stars" },
  faq: { scene: "none" },
  demo: { scene: "orbits" },
};

/** The footer's list of sections: [label, element id]. */
const SECTIONS: [string, string][] = [
  ["Start", "start"],
  ["Languages", "languages"],
  ["Sandbox", "pipeline"],
  ["Analyzer", "try"],
  ["Saarthi", "saarthi"],
  ["Questions", "faq"],
];

export const SAARTHI_HELLO = {
  title: "Hii! I'm Saarthi",
  text: "Your coding guide in KAIRO. I explain errors in plain words and suggest fixes you can check with a real run.",
};
const START_NAMES: Record<string, string> = { c: "C", python: "Python", java: "Java", javascript: "JavaScript", cpp: "C++", go: "Go" };

/** Arrow keys move between the options of a radio group, like native radios. */
function radioKeys<T extends string>(e: KeyboardEvent<HTMLDivElement>, options: T[], value: T, set: (v: T) => void) {
  const i = options.indexOf(value);
  let next = -1;
  if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % options.length;
  else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + options.length) % options.length;
  if (next < 0) return;
  e.preventDefault();
  set(options[next]);
  (e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")[next] as HTMLElement | undefined)?.focus();
}

/** A link in the entry page's top bar, with its index: scrolls to its chapter (or, for Saarthi, says hello). */
function NavLink({
  children,
  index,
  onClick,
  testId,
  active = false,
  className = "",
}: {
  children: ReactNode;
  index?: string;
  onClick(e: MouseEvent<HTMLButtonElement>): void;
  testId: string;
  active?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      aria-current={active ? "true" : undefined}
      data-magnetic="0.25"
      className={`relative flex shrink-0 items-center whitespace-nowrap rounded-full px-3 py-1.5 transition-colors hover:bg-fg/6 hover:text-fg ${
        active ? "text-fg after:absolute after:inset-x-3 after:-bottom-px after:h-[2px] after:rounded-full after:bg-brand" : ""
      } ${className}`}
    >
      {children}
      {index && (
        <span className="k-sup" aria-hidden>
          {index}
        </span>
      )}
    </button>
  );
}

/**
 * The entry page. Students start as a guest (a name, an emblem and their
 * experience, kept in this browser) or, when the server is connected to
 * Supabase, sign in with Google, GitHub or email.
 */
export function LoginPage({
  motion,
  onEnter,
  onLaunch,
  theme,
  onToggleTheme,
}: {
  motion: boolean;
  onEnter(profile: Profile, startLanguage: string | null): void;
  /** Called the moment the student launches the workspace (starts the curtain). */
  onLaunch?(): void;
  theme: Theme;
  onToggleTheme(): void;
}) {
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState<AvatarId>("comet");
  const [experience, setExperience] = useState<Experience>("new");
  const [start, setStart] = useState<string>("c");
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [mood, setMood] = useState<MascotMood>("wave");
  const [tab, setTab] = useState<"guest" | "signin" | "signup">("guest");
  const [returning] = useState(recentGuests);
  const nameInput = useRef<HTMLInputElement>(null);
  const { fine } = useFx();
  const page = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const scroller = useCallback(() => page.current, []);
  useScrollProgress(scroller, useCallback(() => progress.current, []));
  const hello = useSaarthiHello();
  // Between a phone and a laptop the top bar is full: the logo drops its "COMPILER OS".
  const crowded = useMediaQuery("(min-width: 768px) and (max-width: 1099px)");

  // The chapter under a line 40% down the screen sets the background scene (and the
  // top bar's active link); at the very bottom of the page, the last chapter. The top bar turns to
  // glass once the page has moved.
  const [chapter, setChapter] = useState("hero");
  const [scrolled, setScrolled] = useState(false);
  const install = useInstall();
  useEffect(() => {
    const root = page.current;
    if (!root) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      setScrolled(root.scrollTop > 8);
      const chapters = Array.from(root.querySelectorAll<HTMLElement>("[data-chapter]"));
      if (chapters.length === 0) return;
      const top = root.getBoundingClientRect().top;
      const line = top + root.clientHeight * 0.4;
      let current = chapters[0];
      for (const el of chapters) if (el.getBoundingClientRect().top <= line) current = el;
      if (root.scrollTop + root.clientHeight >= root.scrollHeight - 4) current = chapters[chapters.length - 1];
      setChapter(current.dataset.chapter ?? "hero");
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    root.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  const plan = CHAPTERS[chapter] ?? CHAPTERS.hero;
  const tone = theme;

  const goTo = (id: string) => {
    const target = page.current?.querySelector<HTMLElement>(`#${id}`);
    target?.scrollIntoView({ behavior: motion ? "smooth" : "auto", block: "start" });
  };
  const sayHello = (from: Element | null) => {
    setMood("wave");
    hello({ ...SAARTHI_HELLO, from });
  };
  /** Every "Start coding" button: to the session card, ready to type a name. */
  const startHere = () => {
    setTab("guest");
    goTo("start");
    window.setTimeout(() => nameInput.current?.focus({ preventScroll: true }), motion ? 700 : 0);
  };

  useEffect(() => {
    const timer = window.setTimeout(() => setMood("idle"), 3200);
    return () => window.clearTimeout(timer);
  }, []);

  const enter = (profile: Profile, language: string | null) => {
    setMood("happy");
    setLeaving(true);
    onLaunch?.();
    // With motion on, the curtain covers the page first (0.5 s), then the workspace opens under it.
    window.setTimeout(() => onEnter(profile, language), motion ? 520 : 0);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = cleanName(name);
    if (!clean) {
      setError("Tell Saarthi your name (a nickname is fine).");
      setMood("concerned");
      nameInput.current?.focus();
      return;
    }
    enter(newGuest(clean, avatar, experience), start);
  };

  const greeting = cleanName(name) ? `Namaste, ${cleanName(name)}!` : "Initialize your session";
  const languages = VERIFIED_LANGUAGES.length;
  const chip = (selected: boolean) =>
    `rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
      selected ? "border-brand bg-brand/12 text-brand-fg" : "border-line bg-surface text-muted hover:border-line-strong hover:text-fg"
    }`;

  return (
    <div
      ref={page}
      className={`k-entry k-tone-${tone} k-cursor-zone relative z-10 h-full overflow-y-auto overflow-x-hidden ${leaving && motion ? "k-leave" : ""}`}
      data-testid="login-page"
      data-chapter={chapter}
      data-tone={tone}
    >
      <SceneCanvas scene={plan.scene} motion={motion} tone={tone} className="-z-10" />
      {motion && fine && <CustomCursor />}
      {/* ------------------------------------------------------------ nav */}
      <nav className="k-nav sticky top-0 z-30" data-scrolled={scrolled}>
        <div className="mx-auto flex h-14 max-w-[1320px] items-center gap-2 px-4 sm:px-6">
          <KairoLogo size={30} animated={motion} sub={crowded ? undefined : "COMPILER OS"} />
          <span className="ml-auto hidden items-center text-[13.5px] font-medium text-muted md:flex">
            <NavLink onClick={() => goTo("languages")} testId="nav-languages" index="01" active={chapter === "languages"}>
              {languages} languages
            </NavLink>
            <NavLink onClick={() => goTo("pipeline")} testId="nav-sandbox" index="02" active={chapter === "pipeline"}>
              Sandboxed runs
            </NavLink>
            <NavLink onClick={() => goTo("try")} testId="nav-analyzer" index="03" active={chapter === "try"}>
              Live analyzer
            </NavLink>
            <NavLink onClick={(e) => sayHello(e.currentTarget)} testId="nav-saarthi" index="04" className="text-ai-fg">
              Saarthi AI
            </NavLink>
          </span>
          <InstallButton state={install} className="ml-auto md:ml-3" />
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={theme === "dark" ? "Light theme" : "Dark theme"}
            data-magnetic="0.4"
            className={`${install.available ? "ml-2" : "ml-auto md:ml-3"} flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-muted hover:text-fg`}
          >
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button type="button" onClick={startHere} className="k-pill k-pill-plain ml-1 !hidden !h-9 !pl-3.5 !pr-4 !text-[13px] lg:!inline-flex" data-magnetic="0.3" data-cursor="START">
            <span className="k-pill-dot" />
            <Roll text="Start coding" />
          </button>
        </div>
        <div className="cd-scroll flex items-center gap-1 overflow-x-auto px-3 pb-1.5 text-[12.5px] font-medium text-faint md:hidden">
          <NavLink onClick={() => goTo("languages")} testId="nav-languages-mobile">
            {languages} languages
          </NavLink>
          <NavLink onClick={() => goTo("pipeline")} testId="nav-sandbox-mobile">
            Sandbox
          </NavLink>
          <NavLink onClick={() => goTo("try")} testId="nav-analyzer-mobile">
            Analyzer
          </NavLink>
          <NavLink onClick={(e) => sayHello(e.currentTarget)} testId="nav-saarthi-mobile" className="text-ai-fg">
            Saarthi AI
          </NavLink>
          <NavLink onClick={startHere} testId="nav-start-mobile" className="text-brand-fg">
            Start
          </NavLink>
        </div>
        {/* How far down the page you are. */}
        <div ref={progress} className="k-progress-bar absolute inset-x-0 -bottom-px h-[2px] bg-brand" aria-hidden />
      </nav>

      {/* ----------------------------------------------------------- hero */}
      <EntryHero scroller={scroller} languages={languages} mood={mood} onSaarthi={(el) => sayHello(el)} onStart={startHere} />

      {/* ------------------------------- fly with Saarthi through the features */}
      <SaarthiFlight scroller={scroller} theme={theme} onSkip={startHere} />

      {/* ---------------------------------------------- start: the session */}
      <section id="start" data-chapter="start" className="mx-auto max-w-[1320px] scroll-mt-14 px-4 pt-16 sm:px-6 lg:pt-12">
        <SectionHead index="01" label="Start" meta="Guest or account · nothing to install" />
        {/* On a phone the card comes right after the statement; on a wide screen it sits on the right and stays in view. */}
        <div className="mt-10 grid gap-x-16 gap-y-12 [grid-template-areas:'statement'_'card'_'notes'] lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:[grid-template-areas:'statement_card'_'notes_card'] lg:[grid-template-rows:auto_1fr]">
          <ScrubText
            scroller={scroller}
            as="h2"
            className="k-statement k-indent min-w-0 text-fg [grid-area:statement]"
            parts={["Tell Saarthi who you are and your workspace opens in seconds.", { text: " Your code stays in this browser until you press Run.", className: "text-faint" }]}
          />
          <div className="min-w-0 [grid-area:notes]">
            <StartNotes languages={languages} />
          </div>

          {/* ------------------------------------------------------ card */}
          <div className="min-w-0 [grid-area:card] lg:sticky lg:top-20 lg:self-start">
            <div className="k-hud relative w-full rounded-xl border border-line-strong bg-surface p-6 shadow-[var(--cd-shadow)] sm:p-7">
              <div role="tablist" aria-label="How to start" className="k-tabline mb-6">
                {(
                  [
                    ["guest", "Guest"],
                    ["signin", "Sign in"],
                    ["signup", "Create account"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => {
                      setTab(id);
                      setMood(id === "guest" ? "idle" : "wave");
                    }}
                    data-testid={`login-tab-${id}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {tab !== "guest" ? (
                <AccountPanel mode={tab} onGuest={() => setTab("guest")} onMode={setTab} />
              ) : (
                <>
                  <p className="k-label flex items-center gap-2">
                    <TerminalSquare size={13} className="text-brand-fg" /> Session / guest
                  </p>
                  <h3 className="mt-2 text-[1.75rem] font-semibold leading-tight tracking-[-0.03em] text-fg" data-testid="login-greeting">
                    {greeting}
                  </h3>
                  <p className="mt-1 text-sm text-muted">I'm Saarthi. Tell me who you are and I'll set up your workspace.</p>

                  {returning.length > 0 && (
                    <div className="mt-5">
                      <p className="k-label">Continue where you left off</p>
                      <div className="mt-2 flex flex-col">
                        {returning.slice(0, 3).map((guest) => (
                          <button
                            key={guest.id}
                            type="button"
                            data-testid={`recent-guest-${guest.id}`}
                            onClick={() => enter(guest, null)}
                            data-cursor="RESUME"
                            className="group flex items-center gap-3 border-b border-line py-2.5 text-left transition-colors last:border-b-0 hover:text-brand-fg"
                          >
                            <Avatar id={guest.avatar} size={30} />
                            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-fg group-hover:text-brand-fg">{guest.name}</span>
                            <ArrowRight size={16} className="text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-brand-fg" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <form className="mt-5 flex flex-col gap-5" onSubmit={submit} noValidate>
                    <div>
                      <label htmlFor="login-name" className="k-label">
                        What should Saarthi call you?
                      </label>
                      <input
                        id="login-name"
                        ref={nameInput}
                        data-testid="login-name"
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          setError(null);
                          if (mood === "concerned") setMood("idle");
                        }}
                        maxLength={32}
                        autoComplete="nickname"
                        placeholder="Your name or a nickname"
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? "login-name-error" : undefined}
                        className="mt-2 h-12 w-full rounded-lg border border-line-strong bg-raised px-4 font-mono text-sm text-fg outline-none transition-shadow placeholder:font-sans placeholder:text-faint focus:border-brand focus:bg-surface focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--cd-brand)_25%,transparent)]"
                      />
                      {error && (
                        <p id="login-name-error" role="alert" className="mt-1 text-xs text-danger-fg">
                          {error}
                        </p>
                      )}
                    </div>

                    <div>
                      <p id="login-avatar-label" className="k-label">
                        Choose your emblem
                      </p>
                      <div
                        role="radiogroup"
                        aria-labelledby="login-avatar-label"
                        className="mt-2 grid grid-cols-8 gap-1.5"
                        onKeyDown={(e) => radioKeys(e, AVATARS.map((a) => a.id), avatar, setAvatar)}
                      >
                        {AVATARS.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            role="radio"
                            aria-checked={avatar === a.id}
                            aria-label={a.label}
                            title={a.label}
                            tabIndex={avatar === a.id ? 0 : -1}
                            data-testid={`login-avatar-${a.id}`}
                            onClick={() => setAvatar(a.id)}
                            className={`flex aspect-square items-center justify-center rounded-[30%] transition-transform hover:scale-105 ${
                              avatar === a.id ? "scale-105 ring-2 ring-brand ring-offset-2 ring-offset-[var(--cd-surface)]" : "opacity-70 hover:opacity-100"
                            }`}
                          >
                            <Avatar id={a.id} size={34} />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p id="login-exp-label" className="k-label">
                        How much have you coded?
                      </p>
                      <div
                        role="radiogroup"
                        aria-labelledby="login-exp-label"
                        className="mt-2 flex flex-wrap gap-1.5"
                        onKeyDown={(e) => radioKeys(e, EXPERIENCE.map((x) => x.id), experience, setExperience)}
                      >
                        {EXPERIENCE.map((x) => (
                          <button
                            key={x.id}
                            type="button"
                            role="radio"
                            aria-checked={experience === x.id}
                            tabIndex={experience === x.id ? 0 : -1}
                            data-testid={`login-experience-${x.id}`}
                            onClick={() => setExperience(x.id)}
                            title={x.hint}
                            className={chip(experience === x.id)}
                          >
                            {x.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p id="login-start-label" className="k-label">
                        Start with
                      </p>
                      <div
                        role="radiogroup"
                        aria-labelledby="login-start-label"
                        className="mt-2 flex flex-wrap gap-1.5"
                        onKeyDown={(e) => radioKeys(e, START_WITH, start, setStart)}
                      >
                        {START_WITH.map((id) => (
                          <button
                            key={id}
                            type="button"
                            role="radio"
                            aria-checked={start === id}
                            tabIndex={start === id ? 0 : -1}
                            data-testid={`login-start-${id}`}
                            onClick={() => setStart(id)}
                            className={`${chip(start === id)} flex items-center gap-1.5`}
                          >
                            <span className="font-mono text-[10px] opacity-80">{LANGUAGE_BADGE[id]}</span>
                            {START_NAMES[id]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="k-pill k-pill-brand mt-1 w-full justify-between !h-[52px]"
                      data-testid="login-enter"
                      data-cursor="LAUNCH"
                      disabled={leaving}
                    >
                      <span className="flex items-center gap-3">
                        <span className="k-pill-dot" />
                        <Roll text="Launch workspace" />
                      </span>
                      <span className="k-pill-go">
                        <ArrowRight size={17} />
                      </span>
                    </button>
                    <p className="-mt-2 text-center text-[11px] text-faint">As a guest, your code, badges and streaks stay in this browser.</p>
                  </form>

                  <p className="mt-4 text-center text-[12px] text-muted">
                    Want your progress on every device?{" "}
                    <button type="button" onClick={() => setTab("signup")} className="font-semibold text-brand-fg hover:underline" data-testid="login-create-account">
                      Create an account
                    </button>{" "}
                    or{" "}
                    <button type="button" onClick={() => setTab("signin")} className="font-semibold text-brand-fg hover:underline">
                      sign in
                    </button>
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------- languages and numbers */}
      <div id="languages" data-chapter="languages" className="scroll-mt-14 pt-28">
        <div className="mx-auto max-w-[1320px] px-4 sm:px-6">
          <SectionHead index="02" label="Languages" meta="Real toolchains in a locked sandbox" />
          <SplitText as="h2" observe by="letter" stagger={20} className="k-title mt-10 text-fg" parts={[`${languages} languages.`, { br: true }, { text: "One editor.", className: "text-faint" }]} />
        </div>
        <div className="mt-12">
          <LanguageBand ids={VERIFIED_LANGUAGES} scroller={scroller} />
        </div>
        <section className="mx-auto max-w-[1320px] px-4 pt-28 sm:px-6" aria-label="KAIRO in numbers">
          <SectionHead index="03" label="In numbers" meta="Counted from this build" />
          <Numbers
            stats={[
              {
                value: languages,
                label: "Languages, real toolchains",
                body: "From C, Java and Python to Assembly, Verilog and COBOL, each built and run by its own compiler or interpreter.",
              },
              { value: LIVE_LANGUAGES.size, label: "Live syntax grammars", body: "Tree-sitter parsers in a Web Worker re-read your file 150 ms after you pause." },
              {
                value: exampleCount(VERIFIED_LANGUAGES),
                label: "Ready-made examples",
                body: "Programs that run cleanly and programs with an error to find, each one checked in the sandbox.",
              },
              { value: BADGES.length, label: "Badges to earn", body: "First Build, Bug Squasher, Curious Mind and more, with XP, levels and a daily streak." },
            ]}
          />
          <p className="mt-12 font-mono text-[10.5px] uppercase tracking-[0.14em] text-faint">Plus HTML, CSS and React with a live preview, right in the browser</p>
        </section>
      </div>

      {/* ------------------------------------------------ the pipeline tour */}
      <div id="pipeline" data-chapter="pipeline" className="scroll-mt-14 pt-20">
        <PipelineTour scroller={scroller} onSaarthi={(el) => sayHello(el)} />
      </div>

      {/* ------------------------------------------------------ features */}
      <section data-chapter="features" className="mx-auto max-w-[1320px] px-4 pt-24 sm:px-6" aria-labelledby="features-title">
        <SectionHead index="05" label="What KAIRO does" meta="Compile · Analyze · Explain · Grow" />
        <ScrubText
          scroller={scroller}
          as="h2"
          id="features-title"
          className="k-statement k-indent mt-10 max-w-[70rem] text-fg"
          parts={["One workspace that compiles, checks and explains your code,", { text: " made for people who are learning to program.", className: "text-faint" }]}
        />
        <Services />
      </section>

      {/* --------------------------------------------------------- tools */}
      <section data-chapter="tools" className="pt-28" aria-labelledby="tools-title">
        <div className="mx-auto max-w-[1320px] px-4 sm:px-6">
          <SectionHead index="06" label="Inside the workspace" meta="Six tools, one tab" />
          <div className="mt-14 text-center">
            <SplitText as="h2" id="tools-title" observe by="letter" stagger={20} className="k-title text-fg" parts={["Everything in", { br: true }, { text: "one workspace.", className: "text-faint" }]} />
            <p className="k-lede mx-auto mt-6 max-w-md">Laid out like the editors professionals use, and sized for your first year of code.</p>
          </div>
        </div>
        <ToolRail />
      </section>

      {/* ---------------------------------------------------- playground */}
      <section id="try" data-chapter="try" className="mx-auto max-w-[1320px] scroll-mt-20 px-4 pt-28 sm:px-6">
        <SectionHead index="07" label="Try it here" meta="No sign-up needed" />
        <div className="mt-10 flex flex-wrap items-end justify-between gap-6">
          <SplitText
            as="h2"
            observe
            by="letter"
            stagger={20}
            className="k-title text-fg"
            parts={["Break it.", { br: true }, { text: "Watch it", className: "text-brand-fg" }, " catch it."]}
          />
          <p className="k-lede max-w-md">
            This is the workspace's real live analyzer, running in your browser. Each program below has one slip. Fix it with one click, or make new ones.
          </p>
        </div>
        <Reveal className="mt-10" from="zoom">
          <div className="overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-[var(--cd-shadow)]">
            <Playground />
          </div>
        </Reveal>
      </section>

      {/* ---------------------------------------------- Saarthi's voice */}
      <section id="saarthi" data-chapter="saarthi" className="mx-auto max-w-[1320px] scroll-mt-14 px-4 pt-28 sm:px-6" aria-label="What Saarthi says">
        <SectionHead index="08" label="Saarthi" meta="How Saarthi explains a run" />
        <SaarthiVoices />
      </section>

      {/* ------------------------------------------------------------ FAQ */}
      <section id="faq" data-chapter="faq" className="mx-auto max-w-[1320px] scroll-mt-14 px-4 pt-28 sm:px-6">
        <SectionHead index="09" label="FAQ" meta="Short answers" />
        <Faq />
      </section>

      {/* ------------------------------------------- the end: CTA, footer */}
      <div data-chapter="demo" className="pt-28">
        <div className="mx-auto max-w-[1320px] px-4 sm:px-6">
          <CtaBand scroller={scroller} languages={languages} onStart={startHere} />
        </div>
        <EntryFooter links={SECTIONS} onNav={goTo} onStart={startHere} />
      </div>
    </div>
  );
}
