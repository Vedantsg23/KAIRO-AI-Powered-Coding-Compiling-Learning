import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties } from "react";
import { buildTrack, burstPoints, hermite, loopSegments, pointAt, rideMap, rideTarget, springStep, type Knot, type Segment } from "../fx/coaster";
import { burstWidth, CoasterCart, SpeedLines, TONE_COLOR, type ComicTone } from "../fx/ComicBurst";

/**
 * The KAIRO coaster: your code rides a comic-book roller coaster through the
 * seven stops of the pipeline (CODE → VERIFY), hills, a big drop, a
 * loop-the-loop and the sandbox tunnel included. The pipeline tour drives it
 * with its scroll progress: between two stops the cart rides like a real
 * coaster (slow over the crests, fast through the dips, with a little
 * momentum when you scroll fast); at a stop it waits, and the stop's comic
 * "sound" pops up. Purely decorative (aria-hidden): the tour's stepper is the
 * accessible version. With motion off the cart is drawn parked at VERIFY.
 */

interface Stop {
  key: string;
  word: string;
  tone: ComicTone;
  /** Where the stop's burst sits, from the stop: offset and tilt. */
  burst: [dx: number, dy: number, rot: number];
}

const STOPS: Stop[] = [
  { key: "CODE", word: "TAP TAP!", tone: "info", burst: [40, -86, -8] },
  { key: "ANALYZE", word: "SQUIGGLE!", tone: "warn", burst: [104, -6, 7] },
  { key: "DIAGNOSE", word: "BZZT!", tone: "danger", burst: [-10, -72, -6] },
  { key: "EXPLAIN", word: "AHA!", tone: "ai", burst: [26, -78, 6] },
  { key: "FIX", word: "SNAP!", tone: "brand", burst: [0, -66, -7] },
  { key: "COMPILE", word: "VROOM!", tone: "info", burst: [-96, -112, 5] },
  { key: "VERIFY", word: "DING! ✓", tone: "brand", burst: [-6, -72, -5] },
];

/** The world the track lives in (SVG units). */
const W = 1200;
const H = 290;
const GROUND = 252;
/** On a narrow screen the camera zooms in to at least this much of the track, and follows the cart. */
const MIN_VIEW = 500;

const LOOP = { x: 560, y: 148, r: 66 };
const k = (x: number, y: number, a = 0, tension?: number): Knot => ({ x, y, a, tension });
const KNOTS = {
  code: k(56, 190),
  lift: k(150, 120, -45, 0.9),
  analyze: k(232, 52),
  valley: k(330, 222),
  diagnose: k(408, 130),
  approach: k(486, 214),
  loop: k(LOOP.x, LOOP.y + LOOP.r),
  exit: k(634, 214),
  explain: k(712, 200),
  fix: k(832, 98),
  compile: k(968, 218),
  verify: k(1124, 112),
  end: k(1186, 112),
};

function track() {
  const K = KNOTS;
  const segments: Segment[] = [
    hermite(K.code, K.lift),
    hermite(K.lift, K.analyze),
    hermite(K.analyze, K.valley),
    hermite(K.valley, K.diagnose),
    hermite(K.diagnose, K.approach),
    hermite(K.approach, K.loop),
    ...loopSegments(LOOP, LOOP.r),
    hermite(K.loop, K.exit),
    hermite(K.exit, K.explain),
    hermite(K.explain, K.fix),
    hermite(K.fix, K.compile),
    hermite(K.compile, K.verify),
    hermite(K.verify, K.end),
  ];
  const built = buildTrack(segments);
  // The segment each stop starts: code 0, analyze 2, diagnose 4, explain 12, fix 13, compile 14, verify 15.
  const stops = [0, 2, 4, 12, 13, 14, 15].map((i) => built.marks[i]);
  const loopStart = built.marks[6];
  const loopEnd = built.marks[10];
  // Wooden supports every 36 units under the main line (not the loop).
  const posts: { x: number; y: number }[] = [];
  let next = 30;
  for (let i = 1; i < built.samples.length && next < W; i++) {
    const a = built.samples[i - 1];
    const b = built.samples[i];
    if (a.loop || b.loop || b.x <= a.x) continue;
    while (next <= b.x && next >= a.x) {
      const y = a.y + ((b.y - a.y) * (next - a.x)) / (b.x - a.x);
      if (y < GROUND - 22) posts.push({ x: next, y });
      next += 36;
    }
    if (next < a.x) next += 36 * Math.ceil((a.x - next) / 36);
  }
  return { ...built, stops, loopStart, loopEnd, posts };
}

export interface CoasterHandle {
  /** The tour's scroll progress, 0..1. */
  progress(t: number): void;
}

function Burst({ word, tone, x, y, rot, seed, on, size = 1 }: { word: string; tone: ComicTone; x: number; y: number; rot: number; seed: number; on: boolean; size?: number }) {
  const width = burstWidth(word, size);
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <g className="k-coaster-burst" data-on={on} style={{ "--tone": TONE_COLOR[tone] } as CSSProperties}>
        <polygon className="k-coaster-burst-shadow" points={burstPoints(width / 2, 34 * size, 13, seed)} transform="translate(5 5)" />
        <polygon className="k-coaster-burst-star" points={burstPoints(width / 2, 34 * size, 13, seed)} />
        <text className="k-coaster-word" textAnchor="middle" dominantBaseline="central" y={1} style={{ fontSize: 27 * size }}>
          {word}
        </text>
      </g>
    </g>
  );
}

export const CoasterRide = forwardRef<CoasterHandle, { still?: boolean; className?: string }>(function CoasterRide({ still = false, className = "" }, ref) {
  const ride = useMemo(track, []);
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const cart = useRef<SVGGElement>(null);
  const body = useRef<SVGGElement>(null);
  const lines = useRef<SVGGElement>(null);
  const trail = useRef<SVGPathElement>(null);
  // The ride: where the cart should be (from the scroll) and where it is (a spring follows).
  const motion = useRef({ target: still ? ride.stops[6] : 0, pos: still ? ride.stops[6] : 0, vel: 0, at: -1, leg: "", map: (p: number) => p * 0, frame: 0, last: 0 });
  const view = useRef({ w: W, h: H, follow: false });
  const [stop, setStop] = useState(still ? 6 : 0);
  const [arrived, setArrived] = useState<number | null>(still ? 6 : null);
  const [looping, setLooping] = useState(false);

  const place = useRef(() => {});
  place.current = () => {
    const m = motion.current;
    const p = pointAt(ride, m.pos);
    cart.current?.setAttribute("transform", `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${p.angle.toFixed(2)})`);
    trail.current?.style.setProperty("stroke-dashoffset", (ride.length - m.pos).toFixed(2));
    const speed = Math.abs(m.vel);
    if (lines.current) lines.current.style.opacity = Math.min(1, Math.max(0, (speed - 90) / 320)).toFixed(3);
    // A little squash and lean with the speed.
    if (body.current) body.current.style.transform = `skewX(${Math.max(-12, Math.min(12, -m.vel / 60)).toFixed(2)}deg)`;
    const v = view.current;
    if (svg.current) {
      let x = (W - v.w) / 2;
      let y = (H - v.h) / 2;
      if (v.follow) {
        x = Math.min(W - v.w, Math.max(0, p.x - v.w * 0.45));
        y = Math.min(H - v.h, Math.max(0, p.y - v.h * 0.55));
      }
      svg.current.setAttribute("viewBox", `${x.toFixed(1)} ${y.toFixed(1)} ${v.w.toFixed(1)} ${v.h.toFixed(1)}`);
    }
    // Which stop the cart is at (for the comic sound), and the loop shout.
    const at = ride.stops.findIndex((s) => Math.abs(s - m.pos) < 5);
    const settledAt = at >= 0 && Math.abs(m.target - ride.stops[at]) < 1 ? at : null;
    setArrived((a) => (a === settledAt ? a : settledAt));
    const inLoop = m.pos > ride.loopStart && m.pos < ride.loopEnd;
    setLooping((l) => (l === inLoop ? l : inLoop));
  };

  const tick = useRef((now: number) => {
    void now;
  });
  tick.current = (now: number) => {
    const m = motion.current;
    m.frame = 0;
    const dt = Math.min(1 / 30, m.last ? (now - m.last) / 1000 : 1 / 60);
    m.last = now;
    const next = springStep(m.pos, m.vel, m.target, dt);
    m.pos = next.pos;
    m.vel = next.vel;
    if (Math.abs(m.target - m.pos) < 0.05 && Math.abs(m.vel) < 0.5) {
      m.pos = m.target;
      m.vel = 0;
      m.last = 0;
      place.current();
      return;
    }
    place.current();
    m.frame = requestAnimationFrame((t) => tick.current(t));
  };

  useImperativeHandle(
    ref,
    () => ({
      progress(t: number) {
        if (still) return;
        const m = motion.current;
        const { from, to, p } = rideTarget(t, STOPS.length);
        const leg = `${from}-${to}`;
        if (leg !== m.leg) {
          m.leg = leg;
          m.map = rideMap(ride, ride.stops[from], ride.stops[to]);
        }
        m.target = m.map(p);
        setStop((s) => (s === to ? s : to));
        if (!m.frame) m.frame = requestAnimationFrame((now) => tick.current(now));
      },
    }),
    [ride, still],
  );

  // The camera: fit the band, or on a narrow one zoom in and follow the cart.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const { width, height } = el.getBoundingClientRect();
      if (!width || !height) return;
      const aspect = width / height;
      const v = view.current;
      if (H * aspect >= W) Object.assign(v, { w: H * aspect, h: H, follow: false });
      else if (H * aspect >= MIN_VIEW) Object.assign(v, { w: H * aspect, h: H, follow: true });
      else Object.assign(v, { w: MIN_VIEW, h: MIN_VIEW / aspect, follow: true });
      place.current();
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const m = motion.current;
    return () => {
      cancelAnimationFrame(m.frame);
      // A remount (React's strict mode does one) must be able to start the ride again.
      m.frame = 0;
      m.last = 0;
    };
  }, []);

  const ground = `M-2400 ${GROUND} H${W + 2400}`;
  const tunnel = { x: 914, w: 108, top: 150 };
  return (
    <div ref={box} className={`k-coaster ${className}`} aria-hidden data-testid="coaster" data-stop={STOPS[stop].key} data-still={still || undefined}>
      <p className="k-coaster-caption">
        The KAIRO coaster <span>· your code rides the pipeline</span>
      </p>
      <svg ref={svg} className="k-coaster-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
        <defs>
          <pattern id="k-coaster-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="7" className="k-coaster-hatch" />
          </pattern>
        </defs>
        {/* Beside the ride (seen on a wide screen only): the queue sign and the finish flag. */}
        <g className="k-coaster-scenery">
          <line x1={-46} y1={GROUND} x2={-46} y2={150} className="k-coaster-pole" />
          <g transform="translate(-92 128) rotate(-4)">
            <rect x={-74} y={-22} width={148} height={44} rx={4} className="k-coaster-sign" />
            <text textAnchor="middle" dominantBaseline="central" y={1} className="k-coaster-sign-text k-coaster-sign-big">
              ALL ABOARD ▸
            </text>
          </g>
          <line x1={1262} y1={GROUND} x2={1262} y2={112} className="k-coaster-pole" />
          <g transform="translate(1262 112)">
            <rect x={0} y={0} width={84} height={52} className="k-coaster-flag" />
            {Array.from({ length: 24 }, (_, i) => (i + Math.floor(i / 6)) % 2 === 0 && <rect key={i} x={(i % 6) * 14} y={Math.floor(i / 6) * 13} width={14} height={13} className="k-coaster-flag-check" />)}
            <rect x={0} y={0} width={84} height={52} className="k-coaster-flag-edge" />
          </g>
        </g>
        {/* The ground, and the wooden supports under the track. */}
        <path d={ground} className="k-coaster-ground" />
        <rect x={-2400} y={GROUND} width={W + 4800} height={40} fill="url(#k-coaster-hatch)" className="k-coaster-earth" />
        {ride.posts.map((p, i) => (
          <g key={i} className="k-coaster-post">
            <line x1={p.x} y1={p.y + 5} x2={p.x} y2={GROUND} />
            {i % 2 === 0 && ride.posts[i + 1] && Math.abs(ride.posts[i + 1].y - p.y) < 60 && (
              <line className="k-coaster-brace" x1={p.x} y1={GROUND - 6} x2={ride.posts[i + 1].x} y2={Math.max(p.y, ride.posts[i + 1].y) + 14} />
            )}
          </g>
        ))}
        <line x1={LOOP.x} y1={LOOP.y + LOOP.r + 6} x2={LOOP.x} y2={GROUND} className="k-coaster-post-line" />
        {/* The sandbox tunnel's back wall. */}
        <rect x={tunnel.x} y={tunnel.top} width={tunnel.w} height={GROUND - tunnel.top} rx={6} className="k-coaster-tunnel-back" />
        {/* The track: crossties, two rails, and the trail the cart has ridden. */}
        <path d={ride.d} className="k-coaster-ties" />
        <path d={ride.d} className="k-coaster-rail" />
        <path d={ride.d} className="k-coaster-rail-gap" />
        <path
          ref={trail}
          d={ride.d}
          className="k-coaster-trail"
          style={{ strokeDasharray: `${ride.length.toFixed(2)} ${ride.length.toFixed(2)}`, strokeDashoffset: (ride.length - motion.current.pos).toFixed(2) }}
        />
        {/* The stops: a platform and a tag on the ground. */}
        {ride.stops.map((s, i) => {
          const p = pointAt(ride, s);
          const state = i < stop ? "done" : i === stop ? "now" : "next";
          return (
            <g key={STOPS[i].key} className="k-coaster-stop" data-state={state}>
              <rect x={p.x - 20} y={p.y + 6} width={40} height={7} rx={2} className="k-coaster-platform" />
              <g transform={`translate(${p.x} ${GROUND + 19})`}>
                <rect x={-52} y={-12} width={104} height={24} rx={3} className="k-coaster-tag" />
                <text textAnchor="middle" dominantBaseline="central" className="k-coaster-tag-text">
                  {String(i + 1).padStart(2, "0")} {STOPS[i].key}
                </text>
              </g>
            </g>
          );
        })}
        {/* The cart: your code, riding. Speed lines behind it when it is fast. */}
        <g ref={cart} className="k-coaster-cart" transform={`translate(${pointAt(ride, motion.current.pos).x} ${pointAt(ride, motion.current.pos).y})`}>
          <g ref={lines} className="k-coaster-speed" style={{ opacity: 0 }}>
            <SpeedLines />
          </g>
          <g ref={body} className="k-coaster-lean">
            <g key={arrived ?? "ride"} className="k-coaster-body" data-arrived={arrived !== null}>
              <CoasterCart lamp={TONE_COLOR[STOPS[stop].tone]} />
            </g>
          </g>
        </g>
        {/* The sandbox tunnel's front frame: the cart is seen inside it. */}
        <g className="k-coaster-tunnel">
          <path d={`M${tunnel.x} ${GROUND} V${tunnel.top + 8} Q${tunnel.x} ${tunnel.top} ${tunnel.x + 8} ${tunnel.top} H${tunnel.x + tunnel.w - 8} Q${tunnel.x + tunnel.w} ${tunnel.top} ${tunnel.x + tunnel.w} ${tunnel.top + 8} V${GROUND}`} />
          <rect x={tunnel.x - 6} y={tunnel.top - 22} width={tunnel.w + 12} height={24} rx={3} className="k-coaster-sign" />
          <text x={tunnel.x + tunnel.w / 2} y={tunnel.top - 10} textAnchor="middle" dominantBaseline="central" className="k-coaster-sign-text">
            SANDBOX
          </text>
        </g>
        {/* The comic sounds: one per stop, and one for the loop. */}
        {ride.stops.map((s, i) => {
          const p = pointAt(ride, s);
          const [dx, dy, rot] = STOPS[i].burst;
          return <Burst key={STOPS[i].key} word={STOPS[i].word} tone={STOPS[i].tone} x={p.x + dx} y={p.y + dy} rot={rot} seed={i + 3} on={arrived === i} />;
        })}
        <Burst word="WHEEE!" tone="warn" x={LOOP.x + 92} y={LOOP.y - LOOP.r - 8} rot={8} seed={11} on={looping} size={0.9} />
      </svg>
    </div>
  );
});
