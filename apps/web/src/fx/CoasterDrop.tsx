import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { KairoMark } from "../layout/Logo";
import { buildTrack, hermite, pointAt, rideMap, type Knot } from "./coaster";
import { CoasterCart, ComicBurst, SpeedLines } from "./ComicBurst";

const k = (x: number, y: number, a = 0, tension?: number): Knot => ({ x, y, a, tension });

/** How long the drop lasts before the workspace takes over (ms). */
const DURATION = 1150;
/** When the cart tips over the crest, and how long it takes to ride out of the screen (ms). */
const RIDE_START = 120;
const RIDE_TIME = 700;
/** The scene's own units; it covers the screen like a background image. */
const VW = 1600;
const VH = 900;
/** The cart's size in scene units (it is drawn 60 units wide at scale 1). */
const CART = 2.3;

/**
 * The jump into the workspace, as a coaster drop: a comic track across the
 * screen, your code's cart tips over the crest and plunges down the drop and
 * out of the frame ("WHOOSH!"), then the page fades to the workspace. The
 * speed comes from the height it has fallen, like the entry page's coaster.
 *
 * The workspace mounts underneath while this plays, which keeps the main
 * thread busy, so every moving part is a Web Animation of transform or
 * opacity only (the browser runs those off the main thread): the ride's
 * keyframes are computed once from the track. It never takes a click
 * (pointer-events: none) and is skipped with motion off.
 */
export function CoasterDrop({ onDone }: { onDone(): void }) {
  const ride = useMemo(() => {
    const crest = k(470, 190);
    const track = buildTrack([hermite(k(-120, 290, -6), crest), hermite(crest, k(930, 770)), hermite(k(930, 770), k(1760, 330, -22))]);
    const bottom = track.samples.reduce((low, s) => (s.y > low.y ? s : low), track.samples[0]).s;
    // From just before the crest, down the drop, to off the right edge.
    const from = track.marks[1] - 120;
    const map = rideMap(track, from, track.length, 200, (p) => p);
    const frames = 36;
    const points = Array.from({ length: frames + 1 }, (_, i) => pointAt(track, map(i / frames)));
    // Speed (scene units per ms) between keyframes, for the speed lines.
    const speeds = points.map((p, i) => (i === 0 ? 0 : (p.s - points[i - 1].s) / (RIDE_TIME / frames)));
    let shoutAt = 1;
    for (let i = 0; i <= frames; i++) {
      if (points[i].s >= bottom - 40) {
        shoutAt = i / frames;
        break;
      }
    }
    return { track, points, speeds, shoutAt };
  }, []);
  const cart = useRef<HTMLDivElement>(null);
  const lines = useRef<SVGGElement>(null);
  // How the scene maps to the screen (it covers it, like background-size: cover).
  const [fit] = useState(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const scale = Math.max(w / VW, h / VH);
    return { scale, x: (w - VW * scale) / 2, y: (h - VH * scale) / 2 };
  });

  useEffect(() => {
    const done = window.setTimeout(onDone, DURATION);
    return () => window.clearTimeout(done);
  }, [onDone]);

  useLayoutEffect(() => {
    const el = cart.current;
    if (!el || typeof el.animate !== "function") return;
    const keyframes = ride.points.map((p) => ({
      transform: `translate(${(fit.x + p.x * fit.scale).toFixed(1)}px, ${(fit.y + p.y * fit.scale).toFixed(1)}px) rotate(${p.angle.toFixed(1)}deg)`,
    }));
    const timing: KeyframeAnimationOptions = { duration: RIDE_TIME, delay: RIDE_START, fill: "both", easing: "linear" };
    const animations = [el.animate(keyframes, timing)];
    const speed = lines.current;
    if (speed && typeof speed.animate === "function") {
      animations.push(speed.animate(ride.speeds.map((v) => ({ opacity: Math.min(1, Math.max(0, (v - 0.7) / 1.6)) })), timing));
    }
    return () => animations.forEach((a) => a.cancel());
  }, [ride, fit]);

  const size = 60 * CART * fit.scale;
  const start = ride.points[0];
  return (
    <div className="k-drop" aria-hidden data-testid="curtain">
      <svg className="k-drop-svg" viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="xMidYMid slice">
        <path d={ride.track.d} className="k-drop-track" />
        <path d={ride.track.d} className="k-drop-track-gap" />
      </svg>
      <div
        ref={cart}
        className="k-drop-cart"
        style={{ transform: `translate(${fit.x + start.x * fit.scale}px, ${fit.y + start.y * fit.scale}px) rotate(${start.angle}deg)` } as CSSProperties}
      >
        {/* The cart's wheels sit on the rail at the element's origin. */}
        <svg width={size * 2} height={size * 1.2} viewBox="-60 -60 120 72" style={{ left: -size, top: -size }}>
          <g ref={lines} className="k-coaster-speed" style={{ opacity: 0 }}>
            <SpeedLines />
          </g>
          <CoasterCart />
        </svg>
      </div>
      <div className="k-drop-shout" style={{ animationDelay: `${Math.round(RIDE_START + ride.shoutAt * RIDE_TIME)}ms` }}>
        <ComicBurst word="WHOOSH!" tone="warn" size={1.7} seed={5} />
      </div>
      <div className="k-drop-label">
        <KairoMark size={40} animated />
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.3em]">Launching workspace</span>
      </div>
    </div>
  );
}
