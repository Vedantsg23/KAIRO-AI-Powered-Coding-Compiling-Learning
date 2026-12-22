/**
 * The geometry and the "physics" of the KAIRO coaster: a track made of cubic
 * Bézier segments (hills, drops and one loop-the-loop), sampled once into
 * points with their arc length and direction, so that a cart can be placed
 * at any distance along it. Pure functions, no DOM: the ride component
 * (auth/CoasterRide.tsx) draws the track and moves the cart.
 */

export interface Pt {
  x: number;
  y: number;
}

/** A point the track passes through, and the direction it is heading there (degrees; 0 = right, -90 = up, since SVG's y grows down). */
export interface Knot extends Pt {
  a: number;
  /** How far the curve keeps its direction (1 = a third of the distance to the next knot). */
  tension?: number;
}

export interface Segment {
  p0: Pt;
  p1: Pt;
  p2: Pt;
  p3: Pt;
  /** Part of the loop-the-loop (the ride shouts there; no supports under it). */
  loop?: boolean;
}

export interface Sample extends Pt {
  /** Distance along the track from its start. */
  s: number;
  /** Direction of travel in degrees. */
  angle: number;
  loop: boolean;
}

export interface Track {
  /** SVG path data for the whole track. */
  d: string;
  samples: Sample[];
  length: number;
  /** Distance of the start of every segment, and of the end of the last one. */
  marks: number[];
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** A smooth (C1) cubic from one knot to the next: the Hermite curve with the knots' directions. */
export function hermite(k0: Knot, k1: Knot): Segment {
  const d = Math.hypot(k1.x - k0.x, k1.y - k0.y);
  const h0 = (d / 3) * (k0.tension ?? 1);
  const h1 = (d / 3) * (k1.tension ?? 1);
  return {
    p0: { x: k0.x, y: k0.y },
    p1: { x: k0.x + Math.cos(rad(k0.a)) * h0, y: k0.y + Math.sin(rad(k0.a)) * h0 },
    p2: { x: k1.x - Math.cos(rad(k1.a)) * h1, y: k1.y - Math.sin(rad(k1.a)) * h1 },
    p3: { x: k1.x, y: k1.y },
  };
}

/**
 * A full vertical loop, as four quarter circles: in at the bottom heading
 * right, up the right side, over the top heading left, down the left side
 * and out at the bottom again, heading right.
 */
export function loopSegments(center: Pt, r: number): Segment[] {
  const k = 0.5523 * r;
  const { x, y } = center;
  const B = { x, y: y + r };
  const R = { x: x + r, y };
  const T = { x, y: y - r };
  const L = { x: x - r, y };
  return [
    { p0: B, p1: { x: x + k, y: y + r }, p2: { x: x + r, y: y + k }, p3: R, loop: true },
    { p0: R, p1: { x: x + r, y: y - k }, p2: { x: x + k, y: y - r }, p3: T, loop: true },
    { p0: T, p1: { x: x - k, y: y - r }, p2: { x: x - r, y: y - k }, p3: L, loop: true },
    { p0: L, p1: { x: x - r, y: y + k }, p2: { x: x - k, y: y + r }, p3: B, loop: true },
  ];
}

function bezier(seg: Segment, t: number): Pt {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * seg.p0.x + b * seg.p1.x + c * seg.p2.x + d * seg.p3.x,
    y: a * seg.p0.y + b * seg.p1.y + c * seg.p2.y + d * seg.p3.y,
  };
}

function derivative(seg: Segment, t: number): Pt {
  const u = 1 - t;
  return {
    x: 3 * u * u * (seg.p1.x - seg.p0.x) + 6 * u * t * (seg.p2.x - seg.p1.x) + 3 * t * t * (seg.p3.x - seg.p2.x),
    y: 3 * u * u * (seg.p1.y - seg.p0.y) + 6 * u * t * (seg.p2.y - seg.p1.y) + 3 * t * t * (seg.p3.y - seg.p2.y),
  };
}

const f = (n: number) => Number(n.toFixed(2));

/** Samples the segments (`perSegment` points each) into a track with arc lengths. */
export function buildTrack(segments: Segment[], perSegment = 48): Track {
  const samples: Sample[] = [];
  const marks: number[] = [];
  let s = 0;
  let prev: Pt | null = null;
  segments.forEach((seg, index) => {
    // A segment starts where the last one ended (its first point is that sample).
    marks.push(s);
    for (let i = index === 0 ? 0 : 1; i <= perSegment; i++) {
      const t = i / perSegment;
      const p = bezier(seg, t);
      const dv = derivative(seg, t);
      if (prev) s += Math.hypot(p.x - prev.x, p.y - prev.y);
      samples.push({ x: p.x, y: p.y, s, angle: (Math.atan2(dv.y, dv.x) * 180) / Math.PI, loop: Boolean(seg.loop) });
      prev = p;
    }
  });
  marks.push(s);
  const d = segments
    .map((seg, i) => `${i === 0 ? `M${f(seg.p0.x)} ${f(seg.p0.y)} ` : ""}C${f(seg.p1.x)} ${f(seg.p1.y)} ${f(seg.p2.x)} ${f(seg.p2.y)} ${f(seg.p3.x)} ${f(seg.p3.y)}`)
    .join(" ");
  return { d, samples, length: s, marks };
}

/** Interpolates angles the short way round (the loop crosses ±180°). */
function mixAngle(a: number, b: number, t: number): number {
  let delta = b - a;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return a + delta * t;
}

/** The point at distance `s` along the track (clamped to its ends). */
export function pointAt(track: Track, s: number): Sample {
  const { samples } = track;
  if (s <= 0) return samples[0];
  if (s >= track.length) return samples[samples.length - 1];
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s <= s) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const t = b.s === a.s ? 0 : (s - a.s) / (b.s - a.s);
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    s,
    angle: mixAngle(a.angle, b.angle, t),
    loop: t < 0.5 ? a.loop : b.loop,
  };
}

/** The pipeline's seven stops, as both coasters show them: the stage, its comic "sound" and its colour. */
export const PIPELINE_STOPS: readonly { key: string; word: string; tone: "info" | "warn" | "danger" | "ai" | "brand" }[] = [
  { key: "CODE", word: "TAP TAP!", tone: "info" },
  { key: "ANALYZE", word: "SQUIGGLE!", tone: "warn" },
  { key: "DIAGNOSE", word: "BZZT!", tone: "danger" },
  { key: "EXPLAIN", word: "AHA!", tone: "ai" },
  { key: "FIX", word: "SNAP!", tone: "brand" },
  { key: "COMPILE", word: "VROOM!", tone: "info" },
  { key: "VERIFY", word: "DING! ✓", tone: "brand" },
];

export const smootherstep = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (6 * x - 15) + 10);
};

/**
 * How a coaster really rides from one station to the next: slow over the
 * crests, fast through the dips (speed from the height it has fallen, as
 * v² = v₀² + 2gh), starting and stopping gently at the stations (`ease`;
 * pass `(p) => p` for a ride that does not stop). Returns a function from
 * ride progress (0..1, e.g. from the scroll) to distance.
 */
export function rideMap(track: Track, from: number, to: number, steps = 160, ease: (p: number) => number = smootherstep): (p: number) => number {
  if (to <= from) return () => from;
  const ds = (to - from) / steps;
  const ys: number[] = [];
  for (let i = 0; i <= steps; i++) ys.push(pointAt(track, from + i * ds).y);
  const top = Math.min(...ys);
  // Speed grows with the drop below the highest point of this stretch; about 3.5× faster after a 150-unit drop.
  const speed = (y: number) => Math.sqrt(1 + 0.075 * (y - top));
  const times = [0];
  for (let i = 1; i <= steps; i++) times.push(times[i - 1] + ds / ((speed(ys[i - 1]) + speed(ys[i])) / 2));
  const total = times[steps];
  return (p: number) => {
    const target = ease(Math.min(1, Math.max(0, p))) * total;
    let lo = 0;
    let hi = steps;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= target) lo = mid;
      else hi = mid;
    }
    const span = times[hi] - times[lo];
    const t = span === 0 ? 0 : (target - times[lo]) / span;
    return from + (lo + t) * ds;
  };
}

/**
 * Where the cart should be for a scroll progress `t` (0..1) through `count`
 * stations: each station owns 1/count of the scroll. In the first part of a
 * station's share (`ride`) the cart rides there from the previous station;
 * for the rest it waits at the station. Station 0 is where the ride starts.
 */
export function rideTarget(t: number, count: number, ride = 0.55): { from: number; to: number; p: number } {
  const x = Math.min(0.999999, Math.max(0, t)) * count;
  const i = Math.floor(x);
  const u = x - i;
  if (i === 0 || u >= ride) return { from: i, to: i, p: 1 };
  return { from: i - 1, to: i, p: u / ride };
}

/** A jagged comic "burst" (a star with uneven spikes), as SVG polygon points around 0,0. */
export function burstPoints(rx: number, ry: number, spikes = 12, seed = 1): string {
  let state = seed * 9301 + 49297;
  const rand = () => {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  };
  const points: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const angle = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
    const out = i % 2 === 0;
    const k = out ? 1 - rand() * 0.16 : 0.68 + rand() * 0.1;
    points.push(`${f(Math.cos(angle) * rx * k)},${f(Math.sin(angle) * ry * k)}`);
  }
  return points.join(" ");
}

/** A critically damped spring step: moves `pos` toward `target`, returns the new position and velocity. */
export function springStep(pos: number, vel: number, target: number, dt: number, stiffness = 95): { pos: number; vel: number } {
  const damping = 2 * Math.sqrt(stiffness);
  const accel = stiffness * (target - pos) - damping * vel;
  const v = vel + accel * dt;
  return { pos: pos + v * dt, vel: v };
}
