import { ArrowDown, ChevronsDown } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ComicBurst, TONE_COLOR } from "../fx/ComicBurst";
import { clamp, useFx } from "../fx/context";
import type { FlightScene, FlightTheme } from "../fx/flight/scene";
import { FLIGHT_STOPS } from "../fx/flight/stops";
import { springStep } from "../fx/motion";
import { VERIFIED_LANGUAGES } from "../layout/LanguagePicker";
import { SaarthiMascot, type MascotMood } from "../mascot/SaarthiMascot";

/**
 * Fly with Saarthi: scroll, and Saarthi, in its own superhero cape, flies
 * you through a city of code and through KAIRO's seven features, one ring
 * each: the languages, the live analyzer, the diagnostics, Saarthi itself,
 * the notebook, the sandbox (a tube of rings) and verified fixes. On the way
 * it climbs over the city, dives between the towers, loops the loop and
 * banks into the turns; at each feature it says what that feature does. The
 * section is tall; its stage stays pinned while the scroll drives the
 * flight, and a caption names each feature. The camera follows the scroll
 * with a spring, so it flies smoothly whatever the wheel or trackpad does.
 *
 * three.js loads only when the flight comes near (its own chunk), and a
 * frame is drawn only while it moves and is on screen. Without WebGL the
 * captions and Saarthi still work over a plain backdrop; with motion off
 * (the app's setting or the system's) there is no flight: the sections below
 * tell the same story.
 */

const LEGS = FLIGHT_STOPS.length - 1;
const LANGUAGES = VERIFIED_LANGUAGES.length;

const CAPTIONS: { title: string; body: string; spec: string }[] = [
  {
    title: `Real compilers, ${LANGUAGES} languages`,
    body: `${LANGUAGES} languages run on their real toolchains (GCC, javac, CPython, rustc, .NET and the rest, exactly as shipped). HTML, CSS and React get a live preview.`,
    spec: "Monaco editor · drafts per language · formatters",
  },
  {
    title: "A live analyzer",
    body: "A Tree-sitter parser in a Web Worker re-reads your file 150 ms after you pause and underlines slips before you press Run.",
    spec: "in your browser · concept at the cursor · quick fixes",
  },
  {
    title: "Clean diagnostics",
    body: "Compiler output from every toolchain becomes one list: each problem pinned to its line and column, with a stable code and a plain-language note.",
    spec: "main.c:3:5 · C_MISSING_SEMICOLON · exact range",
  },
  {
    title: "Saarthi, the AI guide",
    body: "Saarthi explains what went wrong and why from your run's real evidence, and proposes the smallest fix as a diff. Nothing changes until you press Apply.",
    spec: "grounded in the run · diff first · marked when not verified",
  },
  {
    title: "A Python notebook",
    body: "Jupyter-style cells with a Python kernel in your browser: variables are kept between cells, with files, packages and figures.",
    spec: "Pyodide · .ipynb open and download · terminal",
  },
  {
    title: "A locked sandbox",
    body: "Every program compiles and runs in a fresh sandbox with no network and strict limits, in every language.",
    spec: "no network · read-only system · time, memory and output limits",
  },
  {
    title: "Verified by a real run",
    body: "The fixed code runs again in the sandbox, so a fix is called verified only when it really works.",
    spec: "re-run · exit code 0 · verified",
  },
];

/** Saarthi in flight: its face and what it says at each feature (and before take-off). */
const GUIDE: { mood: MascotMood; say: string }[] = [
  { mood: "wave", say: `Here we go! ${LANGUAGES} languages on their real compilers, plus HTML, CSS and React.` },
  { mood: "thinking", say: "While you type, the live analyzer catches slips before you press Run." },
  { mood: "concerned", say: "Errors from every compiler, in one clear list, pinned to the exact line." },
  { mood: "explaining", say: "That's me: I explain each error from your run, then suggest the smallest fix." },
  { mood: "suggesting", say: "Python cells run right in your browser: variables, files, pandas and charts." },
  { mood: "thinking", say: "Every run gets a fresh sandbox: no network, a read-only system, strict limits." },
  { mood: "happy", say: "A fix counts only when a real run proves it. Ready to try your own code?" },
];
const TAKE_OFF: { mood: MascotMood; say: string } = { mood: "wave", say: "Namaste! I'm Saarthi. Scroll, and I'll fly you through KAIRO's features." };

/** The feature the caption shows: the one Saarthi hovers at, or the one it left (until it nearly arrives). */
export function captionStop(t: number): number {
  const x = clamp(t, 0, 1) * LEGS;
  const leg = Math.min(LEGS - 1, Math.floor(x));
  const p = Math.min(1, (x - leg) / 0.75);
  return p >= 0.88 ? leg + 1 : leg;
}

type State = "idle" | "loading" | "ready" | "fallback";

export function SaarthiFlight({ scroller, theme, onSkip }: { scroller: () => HTMLElement | null; theme: FlightTheme; onSkip(): void }) {
  const { motion } = useFx();
  if (!motion) return null;
  return <Flight scroller={scroller} theme={theme} onSkip={onSkip} />;
}

function Flight({ scroller, theme, onSkip }: { scroller: () => HTMLElement | null; theme: FlightTheme; onSkip(): void }) {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const flight = useRef<FlightScene | null>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  /** Scroll progress, the camera's target and position (arc length) and speed. */
  const live = useRef({ t: 0, target: 0, s: 0, v: 0, visible: false, raf: 0, last: 0, dpr: 1, slow: 0, frames: 0, since: 0 });
  const kickRef = useRef<() => void>(() => undefined);
  /** Saarthi leans into the flight with its speed (one CSS variable, written only when it changes). */
  const hero = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>("idle");
  const [stop, setStop] = useState(0);
  const [intro, setIntro] = useState(true);

  // The scroll: progress through the section → caption, and the camera's target.
  useEffect(() => {
    const host = scroller();
    const el = section.current;
    if (!host || !el) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const top = el.getBoundingClientRect().top - host.getBoundingClientRect().top;
      const t = clamp(-top / Math.max(1, el.offsetHeight - host.clientHeight), 0, 1);
      const l = live.current;
      l.t = t;
      setStop(captionStop(t));
      setIntro(t < 0.012);
      if (flight.current) {
        l.target = flight.current.schedule(t).s;
        kickRef.current();
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    host.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      host.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [scroller]);

  // three.js: loaded when the flight comes near, drawing only while it moves and is in view.
  useEffect(() => {
    const host = scroller();
    const el = section.current;
    const box = stage.current;
    const cv = canvas.current;
    if (!host || !el || !box || !cv) return;
    let cancelled = false;
    let loading = false;
    const l = live.current;
    const narrow = () => box.clientWidth < 720;
    const pixelRatio = () => Math.min(window.devicePixelRatio || 1, box.clientWidth * box.clientHeight > 1_700_000 ? 1.25 : 1.5);

    const tick = (now: number) => {
      l.raf = 0;
      const f = flight.current;
      if (!f || !l.visible || document.hidden) {
        el.dataset.moving = "false";
        return;
      }
      let dt = Math.min(0.1, Math.max(0, (now - l.last) / 1000));
      l.last = now;
      // Too slow for this screen (a weak GPU): draw fewer pixels.
      l.frames++;
      if (l.frames === 1) l.since = now;
      if (l.frames === 40) {
        if ((now - l.since) / 39 > 26 && l.dpr > 0.8 && l.slow < 2) {
          l.slow++;
          l.dpr = Math.max(0.75, l.dpr - 0.35);
          f.resize(box.clientWidth, box.clientHeight, l.dpr);
        }
        l.frames = 0;
      }
      while (dt > 0) {
        const h = Math.min(dt, 1 / 120);
        const next = springStep(l.s, l.v, l.target, h, 30);
        l.s = next.pos;
        l.v = clamp(next.vel, -150, 150);
        dt -= h;
      }
      const settled = Math.abs(l.target - l.s) < 0.004 && Math.abs(l.v) < 0.02;
      if (settled) {
        l.s = l.target;
        l.v = 0;
        l.frames = 0;
      }
      f.draw(l.s, l.v, now);
      const lean = Math.round(clamp(l.v * 0.12, -9, 9));
      if (hero.current && hero.current.dataset.lean !== String(lean)) {
        hero.current.dataset.lean = String(lean);
        hero.current.style.setProperty("--lean", `${lean}deg`);
      }
      if (!settled) l.raf = requestAnimationFrame(tick);
      else el.dataset.moving = "false";
    };
    const kick = () => {
      if (l.raf || !flight.current || !l.visible || document.hidden) return;
      l.last = performance.now();
      l.raf = requestAnimationFrame(tick);
      el.dataset.moving = "true";
    };
    kickRef.current = kick;
    const redraw = () => {
      if (flight.current && l.visible) flight.current.draw(l.s, l.v, performance.now());
    };

    const load = async () => {
      if (loading) return;
      loading = true;
      setState("loading");
      try {
        const { createFlightScene } = await import("../fx/flight/scene");
        if (cancelled) return;
        const f = await createFlightScene(cv, { theme: themeRef.current, narrow: narrow() });
        if (cancelled) {
          f.dispose();
          return;
        }
        l.dpr = pixelRatio();
        f.resize(box.clientWidth, box.clientHeight, l.dpr);
        l.target = f.schedule(l.t).s;
        l.s = l.target;
        l.v = 0;
        flight.current = f;
        setState("ready");
        redraw();
        const cost = f.stats();
        el.dataset.drawCalls = String(cost.calls);
        el.dataset.triangles = String(cost.triangles);
      } catch {
        if (!cancelled) setState("fallback");
      }
    };

    // Not before the visitor scrolls: the first screen loads without three.js.
    const wanted = () => l.visible && host.scrollTop > 40;
    const seen = new IntersectionObserver(
      ([entry]) => {
        l.visible = entry.isIntersecting;
        if (wanted()) void load();
        if (l.visible) kick();
      },
      { root: host, rootMargin: "40% 0px" },
    );
    seen.observe(el);
    const scrolled = () => {
      if (wanted()) {
        void load();
        host.removeEventListener("scroll", scrolled);
      }
    };
    host.addEventListener("scroll", scrolled, { passive: true });
    const sized = new ResizeObserver(() => {
      if (!flight.current) return;
      if (!l.slow) l.dpr = pixelRatio();
      flight.current.resize(box.clientWidth, box.clientHeight, l.dpr);
      redraw();
    });
    sized.observe(box);
    const lost = (e: Event) => {
      e.preventDefault();
      flight.current = null;
      setState("fallback");
    };
    cv.addEventListener("webglcontextlost", lost);
    const shown = () => {
      if (!document.hidden) kick();
    };
    document.addEventListener("visibilitychange", shown);
    return () => {
      cancelled = true;
      cancelAnimationFrame(l.raf);
      l.raf = 0;
      seen.disconnect();
      sized.disconnect();
      host.removeEventListener("scroll", scrolled);
      cv.removeEventListener("webglcontextlost", lost);
      document.removeEventListener("visibilitychange", shown);
      flight.current?.dispose();
      flight.current = null;
    };
  }, [scroller]);

  useEffect(() => {
    const f = flight.current;
    if (!f) return;
    f.setTheme(theme);
    f.draw(live.current.s, 0, performance.now());
  }, [theme, state]);

  /** A feature's button: scroll to where Saarthi hovers at it. */
  const jump = (i: number) => {
    const host = scroller();
    const el = section.current;
    if (!host || !el) return;
    const top = el.getBoundingClientRect().top - host.getBoundingClientRect().top + host.scrollTop;
    const total = el.offsetHeight - host.clientHeight;
    const t = i === 0 ? 0.015 : (i - 1 + 0.88) / LEGS;
    host.scrollTo({ top: top + t * total, behavior: "smooth" });
  };

  const current = FLIGHT_STOPS[stop];
  const caption = CAPTIONS[stop];
  const guide = intro ? TAKE_OFF : GUIDE[stop];
  return (
    <section
      ref={section}
      id="fly"
      data-chapter="flight"
      className="k-fly relative"
      style={{ height: `calc(${LEGS} * var(--fly-leg) + 100dvh)` } as CSSProperties}
      aria-label="Fly with Saarthi: a flight through KAIRO's features"
      data-testid="flight"
      data-state={state}
      data-stage={intro ? "TAKE-OFF" : current.key}
    >
      <div ref={stage} className="k-fly-stage" data-cursor="FLY">
        <canvas ref={canvas} className="k-fly-canvas" aria-hidden data-testid="flight-canvas" />
        <div className="k-fly-veil" aria-hidden />
        <div className="k-fly-ui">
          <div className="k-fly-top">
            <p className="k-fly-kicker">
              <span className="k-fly-dot" aria-hidden />
              <span className="max-sm:hidden">Fly with Saarthi ·</span>
              <span className="text-faint">
                stop {String(stop + 1).padStart(2, "0")} / {String(FLIGHT_STOPS.length).padStart(2, "0")}
              </span>
            </p>
            <button type="button" className="k-fly-skip" onClick={onSkip} data-testid="flight-skip">
              Skip<span className="max-sm:hidden"> the flight</span> <ArrowDown size={14} aria-hidden />
            </button>
          </div>

          {intro ? (
            <div className="k-fly-caption" key="intro">
              <p className="k-comic-word k-fly-word" style={{ "--tone": "var(--cd-accent)" } as CSSProperties}>
                Let's fly!
              </p>
              <div className="k-comic-panel k-fly-panel relative">
                <p className="k-fly-title">Seven features, one flight</p>
                <p className="k-fly-body">
                  Scroll, and Saarthi flies you through what KAIRO does: real compilers, the live analyzer, clean diagnostics, the AI guide, the notebook, the sandbox and fixes verified by a real run.
                </p>
              </div>
              <p className="k-fly-cue" aria-hidden>
                <ChevronsDown size={16} /> Scroll to fly
              </p>
            </div>
          ) : (
            <div className="k-fly-caption" key={current.key} data-testid="flight-caption">
              <div className="k-fly-burst" aria-hidden>
                <ComicBurst word={current.word} tone={current.tone} size={0.9} seed={stop + 3} />
              </div>
              <p className="k-comic-word k-fly-word" style={{ "--tone": TONE_COLOR[current.tone] } as CSSProperties}>
                {current.key}
              </p>
              <div className="k-comic-panel k-fly-panel relative">
                <p className="k-fly-title">{caption.title}</p>
                <p className="k-fly-body">{caption.body}</p>
                <p className="k-fly-spec">{caption.spec}</p>
                {stop === FLIGHT_STOPS.length - 1 && (
                  <button type="button" className="k-pill k-pill-brand k-fly-cta" onClick={onSkip} data-testid="flight-start">
                    <span className="k-pill-dot" /> Start coding
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="k-fly-guide" data-testid="flight-saarthi" data-mood={guide.mood}>
            <p key={intro ? "take-off" : current.key} className="k-fly-say k-comic-bubble">
              <span className="k-fly-say-who">Saarthi</span>
              {guide.say}
            </p>
            <div ref={hero} className="k-fly-hero">
              <span className="k-fly-glow" aria-hidden />
              {/* Drawn large; CSS sets its size per screen (about 350 px across on a computer). */}
              <SaarthiMascot variant="flying" size={232} mood={guide.mood} />
            </div>
          </div>

          <nav aria-label="Flight stops" className="k-fly-stops">
            <ol>
              {FLIGHT_STOPS.map((s, i) => (
                <li key={s.key}>
                  <button
                    type="button"
                    onClick={() => jump(i)}
                    aria-current={!intro && i === stop ? "step" : undefined}
                    aria-label={`Fly to stop ${i + 1} of ${FLIGHT_STOPS.length}`}
                    data-state={intro ? "next" : i < stop ? "done" : i === stop ? "now" : "next"}
                    title={s.key}
                  />
                </li>
              ))}
            </ol>
          </nav>
        </div>
      </div>
    </section>
  );
}
