import { ArrowRight, ArrowUpRight } from "lucide-react";
import { useEffect, useRef, type CSSProperties } from "react";
import { CodeField } from "../fx/CodeField";
import { clamp, useFx } from "../fx/context";
import { Scramble, SplitText } from "../fx/text";
import { useMediaQuery } from "../lib/hooks";
import type { MascotMood } from "../mascot/SaarthiMascot";
import { Roll } from "../ui/primitives";
import { HeroStage } from "./HeroStage";
import { Screen, WALL } from "./Screens";

/**
 * The entry page's first screen. A frame holds the headline (rising letter
 * by letter), a short statement with the two ways in, and Saarthi's stage.
 * On a wide screen with motion on, the frame starts full screen and, as the
 * page scrolls, zooms out over a wall of KAIRO's own screens that drift past
 * in opposite directions; then the page moves on. Elsewhere it is a plain
 * hero. One CSS variable (--hero, 0 → 1) drives the zoom, written once per
 * frame on the pinned box.
 */
export function EntryHero({
  scroller,
  languages,
  mood,
  onSaarthi,
  onStart,
}: {
  scroller: () => HTMLElement | null;
  languages: number;
  mood: MascotMood;
  onSaarthi(el: Element): void;
  onStart(): void;
}) {
  const { motion } = useFx();
  const wide = useMediaQuery("(min-width: 1024px)");
  const roomy = useMediaQuery("(min-width: 1280px)");
  const pinned = motion && wide;
  const section = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = scroller();
    const el = section.current;
    const box = pin.current;
    if (!pinned || !host || !el || !box) return;
    let frame = 0;
    let last = "";
    const update = () => {
      frame = 0;
      const top = el.getBoundingClientRect().top - host.getBoundingClientRect().top;
      const t = clamp(-top / Math.max(1, el.offsetHeight - box.offsetHeight), 0, 1);
      // Written only when it changes: once the page is past the hero, scrolling costs nothing here.
      const value = (t * t * (3 - 2 * t)).toFixed(4);
      if (value !== last) box.style.setProperty("--hero", (last = value));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    host.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      host.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      box.style.removeProperty("--hero");
    };
  }, [pinned, scroller]);

  return (
    <section ref={section} data-chapter="hero" aria-labelledby="hero-title" className={`relative ${pinned ? "k-hero-pinned" : ""}`}>
      <div ref={pin} className="k-hero-pin">
        {pinned && (
          <div className="k-hero-wall" aria-hidden>
            {WALL.map((column, c) => (
              <div key={c} className="k-hero-col" style={{ "--dir": c % 2 ? -1 : 1 } as CSSProperties}>
                {/* Twice over, so a column always reaches past the bottom of the screen. */}
                {[...column, ...column].map((spec, i) => (
                  <Screen key={i} spec={spec} />
                ))}
              </div>
            ))}
          </div>
        )}

        <div className="k-hero-frame">
          <div className="k-hero-glow" aria-hidden />
          <CodeField className="absolute inset-0 -z-10 h-full w-full opacity-60 [mask-image:radial-gradient(70%_75%_at_72%_42%,#000_35%,transparent_80%)] dark:opacity-50" />
          <div className="k-hero-grid">
            {/* ------------------------------------------------ statement */}
            <div className="flex min-w-0 flex-col [grid-area:copy]">
              <p className="cd-rise flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-brand-fg">
                <span className="h-px w-6 bg-brand" /> <Scramble text="AI-powered compiler" duration={900} />
              </p>
              <p
                className="cd-rise mt-4 max-w-[27rem] text-[1.3rem] font-semibold leading-[1.26] tracking-[-0.025em] text-fg sm:text-[1.5rem]"
                style={{ animationDelay: "380ms" }}
              >
                Real compilers for {languages} languages, slips flagged while you type, and Saarthi, your AI guide,{" "}
                <span className="text-faint">explaining every error in plain words.</span>
              </p>
              <div className="cd-rise mt-7 flex flex-wrap items-center gap-x-7 gap-y-4" style={{ animationDelay: "480ms" }}>
                <button type="button" onClick={onStart} className="k-pill k-pill-brand" data-magnetic="0.3" data-cursor="START" data-testid="hero-start">
                  <span className="k-pill-dot" />
                  <Roll text="Start coding" />
                  <span className="k-pill-go">
                    <ArrowRight size={15} />
                  </span>
                </button>
                <a href="#try" className="k-arrowlink" data-cursor="PLAY">
                  <Roll text="Try the live analyzer" />
                  <ArrowUpRight size={16} />
                </a>
              </div>
              <p className="cd-rise mt-4 font-mono text-[10.5px] uppercase tracking-[0.14em] text-faint" style={{ animationDelay: "560ms" }}>
                No sign-up needed
              </p>
              {/* Morrow's index: 01/ Code, Compile, Learn. */}
              <ol className="cd-rise mt-auto hidden pt-8 text-[15px] font-medium leading-[1.5] text-fg lg:block" style={{ animationDelay: "640ms" }} aria-label="KAIRO in three words">
                <li>
                  <span className="text-faint">01/</span> Code
                </li>
                <li>Compile</li>
                <li>Learn</li>
              </ol>
            </div>

            {/* ---------------------------------------------------- stage */}
            <div className="k-hero-stagebox cd-rise [grid-area:stage]" style={{ animationDelay: "220ms" }}>
              <HeroStage
                mood={mood}
                size={roomy ? 250 : wide ? 210 : 230}
                onSaarthi={onSaarthi}
                className="mx-auto aspect-[16/11] w-full max-w-[720px] sm:aspect-[16/10] lg:w-[min(100cqw,160cqh)] lg:max-w-none"
              />
            </div>

            {/* ---------------------------------------------------- title */}
            <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-10 gap-y-5 [grid-area:title] lg:pt-4">
              <SplitText
                as="h1"
                id="hero-title"
                by="letter"
                delay={120}
                stagger={24}
                className="k-display min-w-0 text-fg"
                parts={["Code. Compile.", { br: true }, { text: "Learn", className: "text-brand-fg" }, " with KAIRO", { text: ".", className: "text-brand" }]}
              />
              <div className="cd-rise hidden flex-col gap-4 pb-2 text-right text-[13.5px] leading-snug lg:flex" style={{ animationDelay: "700ms" }}>
                <p>
                  <span className="font-semibold text-fg">{languages} real compilers</span>
                  <br />
                  <span className="text-faint">in a locked sandbox</span>
                </p>
                <p>
                  <span className="font-semibold text-ai-fg">Saarthi</span>
                  <br />
                  <span className="text-faint">your AI guide</span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
