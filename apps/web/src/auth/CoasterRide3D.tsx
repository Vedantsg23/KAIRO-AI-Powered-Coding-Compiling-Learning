import { ArrowDown, ChevronsDown } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { PIPELINE_STOPS, springStep } from "../fx/coaster";
import { ComicBurst, TONE_COLOR } from "../fx/ComicBurst";
import { clamp, useFx } from "../fx/context";
import type { RideScene, RideTheme } from "../fx/ride3d/scene";
import { VERIFIED_LANGUAGES } from "../layout/LanguagePicker";
import { useMediaQuery } from "../lib/hooks";
import { SaarthiMascot, type MascotMood } from "../mascot/SaarthiMascot";

/**
 * The KAIRO coaster in 3D: scroll, and you ride in the front cart through a
 * city of code, from the CODE station to the VERIFY station (the lift hill,
 * the big drop, banked turns, a loop-the-loop and the sandbox tunnel on the
 * way), with Saarthi riding along beside you: it changes face at every stop,
 * says what happens there, and leans with the speed. The section is tall; its
 * stage stays pinned while the scroll drives the ride, and a caption names
 * each stop. The cart follows the scroll with a spring, so it rides smoothly
 * whatever the wheel or trackpad does.
 *
 * three.js loads only when the ride comes near (its own chunk), and a frame
 * is drawn only while the ride moves and is on screen. Without WebGL the
 * captions still work over a plain backdrop; with motion off (the app's
 * setting or the system's) there is no ride: the pipeline tour below tells
 * the same story.
 */

const LEGS = PIPELINE_STOPS.length - 1;

const CAPTIONS: { title: string; body: string; spec: string }[] = [
  {
    title: "Write it",
    body: `Pick one of ${VERIFIED_LANGUAGES.length} languages and type in a full code editor. Drafts are kept per language.`,
    spec: "Monaco editor · IntelliSense · format on save",
  },
  {
    title: "Analyzed as you type",
    body: "A parser in your browser re-reads the file as you type and underlines slips before you press Run.",
    spec: "Tree-sitter in a Web Worker · 150 ms after you pause",
  },
  {
    title: "Clean diagnostics",
    body: "Compiler output from GCC, javac, rustc and the rest becomes one list, each problem pinned to its line and column.",
    spec: "main.c:3:5 · C_MISSING_SEMICOLON · exact range",
  },
  {
    title: "Saarthi explains",
    body: "What went wrong, why, and the concept behind it, in plain words and grounded in your real run.",
    spec: "built from the run's evidence · marked when not verified",
  },
  {
    title: "A fix you approve",
    body: "Quick fixes and Saarthi's patch are shown as a diff first. Nothing changes until you press Apply.",
    spec: "diff first · Apply · Ctrl+Z undoes it",
  },
  {
    title: "Real compilers, locked sandbox",
    body: "Your code compiles and runs in a fresh sandbox with no network and strict limits, for every language.",
    spec: "no network · read-only system · time, memory and output limits",
  },
  {
    title: "Verified by a real run",
    body: "The fixed code runs again in the sandbox, so a fix is called verified only when it really works.",
    spec: "re-run · exit code 0 · verified",
  },
];

/** Saarthi on the ride: its face and what it says at each stop (and before the start). */
const GUIDE: { mood: MascotMood; say: string }[] = [
  { mood: "wave", say: "I'm Saarthi, your guide. Your program starts here, in the editor." },
  { mood: "thinking", say: "Line 2 never ends: it's missing a ';'. Caught before you pressed Run." },
  { mood: "concerned", say: "GCC points at line 3, but the ';' belongs at the end of line 2. I show you both." },
  { mood: "explaining", say: "Every C statement ends with ';'. Without it, the compiler reads straight on into printf." },
  { mood: "suggesting", say: "Add ';' to line 2? I show the change first; you decide." },
  { mood: "thinking", say: "Compiling in a fresh sandbox: no network, strict limits." },
  { mood: "happy", say: "It ran again and passed: verified. Ready to try your own code?" },
];
const BOARDING: { mood: MascotMood; say: string } = { mood: "wave", say: "Namaste! Scroll, and we follow one program through KAIRO, from CODE to VERIFY." };

/** The stop the caption shows: the one the cart waits at, or the one it left (until it nearly arrives). */
export function captionStop(t: number): number {
  const x = clamp(t, 0, 1) * LEGS;
  const leg = Math.min(LEGS - 1, Math.floor(x));
  const p = Math.min(1, (x - leg) / 0.75);
  return p >= 0.88 ? leg + 1 : leg;
}

type State = "idle" | "loading" | "ready" | "fallback";

export function CoasterRide3D({ scroller, theme, onSkip }: { scroller: () => HTMLElement | null; theme: RideTheme; onSkip(): void }) {
  const { motion } = useFx();
  if (!motion) return null;
  return <Ride scroller={scroller} theme={theme} onSkip={onSkip} />;
}

function Ride({ scroller, theme, onSkip }: { scroller: () => HTMLElement | null; theme: RideTheme; onSkip(): void }) {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ride = useRef<RideScene | null>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  /** Scroll progress, the cart's target and position (arc length) and speed. */
  const live = useRef({ t: 0, target: 0, s: 0, v: 0, visible: false, raf: 0, last: 0, dpr: 1, slow: 0, frames: 0, since: 0 });
  const kickRef = useRef<() => void>(() => undefined);
  /** Saarthi's seat: leans with the cart's speed (one CSS variable, written only when it changes). */
  const seat = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>("idle");
  const [stop, setStop] = useState(0);
  const [intro, setIntro] = useState(true);
  const wide = useMediaQuery("(min-width: 1024px)");

  // The scroll: progress through the section → caption, and the cart's target.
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
      if (ride.current) {
        l.target = ride.current.schedule(t).s;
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

  // three.js: loaded when the ride comes near, drawing only while it moves and is in view.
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
      const r = ride.current;
      if (!r || !l.visible || document.hidden) {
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
          r.resize(box.clientWidth, box.clientHeight, l.dpr);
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
      r.draw(l.s, l.v, now);
      const lean = Math.round(clamp(l.v * 0.12, -9, 9));
      if (seat.current && seat.current.dataset.lean !== String(lean)) {
        seat.current.dataset.lean = String(lean);
        seat.current.style.setProperty("--lean", `${lean}deg`);
      }
      if (!settled) l.raf = requestAnimationFrame(tick);
      else el.dataset.moving = "false";
    };
    const kick = () => {
      if (l.raf || !ride.current || !l.visible || document.hidden) return;
      l.last = performance.now();
      l.raf = requestAnimationFrame(tick);
      el.dataset.moving = "true";
    };
    kickRef.current = kick;
    const redraw = () => {
      if (ride.current && l.visible) ride.current.draw(l.s, l.v, performance.now());
    };

    const load = async () => {
      if (loading) return;
      loading = true;
      setState("loading");
      try {
        const { createRideScene } = await import("../fx/ride3d/scene");
        if (cancelled) return;
        const r = await createRideScene(cv, { theme: themeRef.current, narrow: narrow() });
        if (cancelled) {
          r.dispose();
          return;
        }
        l.dpr = pixelRatio();
        r.resize(box.clientWidth, box.clientHeight, l.dpr);
        l.target = r.schedule(l.t).s;
        l.s = l.target;
        l.v = 0;
        ride.current = r;
        setState("ready");
        redraw();
        const cost = r.stats();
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
      if (!ride.current) return;
      if (!l.slow) l.dpr = pixelRatio();
      ride.current.resize(box.clientWidth, box.clientHeight, l.dpr);
      redraw();
    });
    sized.observe(box);
    const lost = (e: Event) => {
      e.preventDefault();
      ride.current = null;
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
      ride.current?.dispose();
      ride.current = null;
    };
  }, [scroller]);

  useEffect(() => {
    const r = ride.current;
    if (!r) return;
    r.setTheme(theme);
    r.draw(live.current.s, 0, performance.now());
  }, [theme, state]);

  /** A stop's button: scroll to where the cart waits at it. */
  const jump = (i: number) => {
    const host = scroller();
    const el = section.current;
    if (!host || !el) return;
    const top = el.getBoundingClientRect().top - host.getBoundingClientRect().top + host.scrollTop;
    const total = el.offsetHeight - host.clientHeight;
    const t = i === 0 ? 0.015 : (i - 1 + 0.88) / LEGS;
    host.scrollTo({ top: top + t * total, behavior: "smooth" });
  };

  const current = PIPELINE_STOPS[stop];
  const caption = CAPTIONS[stop];
  const guide = intro ? BOARDING : GUIDE[stop];
  return (
    <section
      ref={section}
      id="ride"
      data-chapter="ride"
      className="k-ride relative"
      style={{ height: `calc(${LEGS} * var(--ride-leg) + 100dvh)` } as CSSProperties}
      aria-label="The KAIRO coaster: a ride through the pipeline, from CODE to VERIFY"
      data-testid="ride3d"
      data-state={state}
      data-stage={intro ? "BOARDING" : current.key}
    >
      <div ref={stage} className="k-ride-stage" data-cursor="RIDE">
        <canvas ref={canvas} className="k-ride-canvas" aria-hidden data-testid="ride3d-canvas" />
        <div className="k-ride-veil" aria-hidden />
        <div className="k-ride-ui">
          <div className="k-ride-top">
            <p className="k-ride-kicker">
              <span className="k-ride-dot" aria-hidden />
              <span className="max-sm:hidden">The KAIRO coaster ·</span>
              <span className="text-faint">
                stop {String(stop + 1).padStart(2, "0")} / {String(PIPELINE_STOPS.length).padStart(2, "0")}
              </span>
            </p>
            <button type="button" className="k-ride-skip" onClick={onSkip} data-testid="ride3d-skip">
              Skip<span className="max-sm:hidden"> the ride</span> <ArrowDown size={14} aria-hidden />
            </button>
          </div>

          {intro ? (
            <div className="k-ride-caption" key="intro">
              <p className="k-comic-word k-ride-word" style={{ "--tone": "var(--cd-accent)" } as CSSProperties}>
                All aboard!
              </p>
              <div className="k-comic-panel k-ride-panel relative">
                <p className="k-ride-title">One program, seven stops</p>
                <p className="k-ride-body">Scroll, and the coaster carries a C program with one missing ';' through KAIRO's pipeline: written, analyzed, diagnosed, explained, fixed, compiled and verified.</p>
              </div>
              <p className="k-ride-cue" aria-hidden>
                <ChevronsDown size={16} /> Scroll to ride
              </p>
            </div>
          ) : (
            <div className="k-ride-caption" key={current.key} data-testid="ride3d-caption">
              <div className="k-ride-burst" aria-hidden>
                <ComicBurst word={current.word} tone={current.tone} size={0.9} seed={stop + 3} />
              </div>
              <p className="k-comic-word k-ride-word" style={{ "--tone": TONE_COLOR[current.tone] } as CSSProperties}>
                {current.key}
              </p>
              <div className="k-comic-panel k-ride-panel relative">
                <p className="k-ride-title">{caption.title}</p>
                <p className="k-ride-body">{caption.body}</p>
                <p className="k-ride-spec">{caption.spec}</p>
                {stop === PIPELINE_STOPS.length - 1 && (
                  <button type="button" className="k-pill k-pill-brand k-ride-cta" onClick={onSkip} data-testid="ride3d-start">
                    <span className="k-pill-dot" /> Start coding
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="k-ride-guide" data-testid="ride3d-saarthi" data-mood={guide.mood}>
            <p key={intro ? "boarding" : current.key} className="k-ride-say k-comic-bubble">
              <span className="k-ride-say-who">Saarthi</span>
              {guide.say}
            </p>
            <div ref={seat} className="k-ride-seat">
              <SaarthiMascot size={wide ? 112 : 60} mood={guide.mood} />
            </div>
          </div>

          <nav aria-label="Coaster stops" className="k-ride-stops">
            <ol>
              {PIPELINE_STOPS.map((s, i) => (
                <li key={s.key}>
                  <button
                    type="button"
                    onClick={() => jump(i)}
                    aria-current={!intro && i === stop ? "step" : undefined}
                    aria-label={`Ride to stop ${i + 1} of ${PIPELINE_STOPS.length}`}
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
