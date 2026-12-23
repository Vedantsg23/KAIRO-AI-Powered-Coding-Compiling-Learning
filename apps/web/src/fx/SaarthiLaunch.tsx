import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { KairoMark } from "../layout/Logo";
import { SaarthiMascot } from "../mascot/SaarthiMascot";
import { ComicBurst } from "./ComicBurst";

/** How long the launch lasts before the workspace takes over (ms). */
const DURATION = 1150;
/** When Saarthi takes off, and how long it takes to fly across and out of the screen (ms). */
const FLY_START = 80;
const FLY_TIME = 760;
/** The flying Saarthi is half as wide again as it is tall. */
const ASPECT = 214 / 142;

/**
 * The jump into the workspace: Saarthi, cape and all, swoops up across the
 * screen from the lower left and out at the top right ("WHOOSH!"), then the
 * page fades to the workspace.
 *
 * The workspace mounts underneath while this plays, which keeps the main
 * thread busy, so every moving part is a Web Animation or CSS animation of
 * transform or opacity only (the browser runs those off the main thread):
 * the flight's keyframes are computed once, along a curve. It never takes a
 * click (pointer-events: none) and is skipped with motion off.
 */
export function SaarthiLaunch({ onDone }: { onDone(): void }) {
  const hero = useRef<HTMLDivElement>(null);
  const [size] = useState(() => Math.round(Math.min(window.innerHeight * 0.38, 300)));

  useEffect(() => {
    const done = window.setTimeout(onDone, DURATION);
    return () => window.clearTimeout(done);
  }, [onDone]);

  useLayoutEffect(() => {
    const el = hero.current;
    if (!el || typeof el.animate !== "function") return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const width = size * ASPECT;
    // A curve from below the lower left corner, swooping low, then up and out past the top right.
    const p0 = { x: -width * 1.15, y: h * 0.72 };
    const p1 = { x: w * 0.38, y: h * 0.9 };
    const p2 = { x: w + width * 0.2, y: -size * 1.4 };
    const steps = 24;
    const keyframes: Keyframe[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x;
      const y = (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y;
      const dx = 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
      const dy = 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
      // The drawing flies to the left; mirrored, it heads right, turned along the curve.
      const heading = (Math.atan2(dy, dx) * 180) / Math.PI;
      keyframes.push({ transform: `translate(${x.toFixed(1)}px, ${(y - size / 2).toFixed(1)}px) rotate(${(heading + 8).toFixed(1)}deg) scaleX(-1)` });
    }
    const animation = el.animate(keyframes, { duration: FLY_TIME, delay: FLY_START, fill: "both", easing: "cubic-bezier(0.4, 0, 0.3, 1)" });
    return () => animation.cancel();
  }, [size]);

  return (
    <div className="k-launch" aria-hidden data-testid="curtain">
      <div className="k-launch-streaks" />
      <div ref={hero} className="k-launch-hero">
        <SaarthiMascot variant="flying" size={size} mood="happy" watch={false} />
      </div>
      <div className="k-launch-shout" style={{ animationDelay: `${Math.round(FLY_START + FLY_TIME * 0.42)}ms` }}>
        <ComicBurst word="WHOOSH!" tone="warn" size={1.7} seed={5} />
      </div>
      <div className="k-launch-label">
        <KairoMark size={40} animated />
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.3em]">Launching workspace</span>
      </div>
    </div>
  );
}
