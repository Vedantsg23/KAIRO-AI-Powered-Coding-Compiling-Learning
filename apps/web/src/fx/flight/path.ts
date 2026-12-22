import { CatmullRomCurve3, Vector3 } from "three";
import { smootherstep } from "../motion";

/**
 * Saarthi's flight path through the city of code, as pure geometry (no
 * renderer): one smooth curve from the LANGUAGES stop up over the city, a
 * dive into a banked turn between the towers, a loop-the-loop, a climb over
 * a ridge, through the sandbox tube and round a last climbing turn to the
 * VERIFIED stop. Sampled once (every half unit) into positions, directions
 * and "up" vectors, so the camera can follow Saarthi anywhere along it.
 *
 * The up vectors come from a rotation-minimising frame (double reflection,
 * Wang et al. 2008): they never twist around the path on their own, turn
 * upside down through the loop and come back upright after it. On flat turns
 * the flight banks into the turn.
 */

export interface FlightPath {
  /** Arc length of the whole path. */
  length: number;
  /** Number of samples and the arc length between two of them. */
  count: number;
  step: number;
  /** x, y, z per sample. */
  pos: Float32Array;
  /** Unit direction of travel. */
  tan: Float32Array;
  /** Unit "up" of the flyer (banked; points to the loop's centre inside the loop). */
  up: Float32Array;
  /** Arc length of each stop, LANGUAGES → VERIFIED. */
  stops: number[];
  /** Arc range of the loop-the-loop and of the sandbox tube. */
  loop: [number, number];
  tunnel: [number, number];
}

export interface PathFrame {
  pos: Vector3;
  tan: Vector3;
  up: Vector3;
}

const P = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** The loop: a vertical circle that drifts sideways, so the way out passes beside the way in. */
const LOOP = { x: 8, drift: 6, bottom: 5.5, r: 11, z: -228 };

function loopPoints(steps = 24): Vector3[] {
  const out: Vector3[] = [];
  const cy = LOOP.bottom + LOOP.r;
  for (let i = 1; i < steps; i++) {
    const phi = (i / steps) * Math.PI * 2;
    out.push(P(LOOP.x + (LOOP.drift * i) / steps, cy - LOOP.r * Math.cos(phi), LOOP.z - LOOP.r * Math.sin(phi)));
  }
  return out;
}

/** The control points; the named ones are the stops and landmarks. */
function controlPoints(): { points: Vector3[]; marks: Record<string, number> } {
  const points: Vector3[] = [];
  const marks: Record<string, number> = {};
  const add = (p: Vector3, mark?: string) => {
    if (mark) marks[mark] = points.length;
    points.push(p);
  };
  add(P(0, 5.5, 16));
  add(P(0, 5.5, 0), "LANGUAGES");
  add(P(0, 5.9, -12));
  // The climb, high over the city.
  add(P(0, 11, -26));
  add(P(0, 18, -42));
  add(P(0, 24, -57));
  add(P(0, 27, -69), "ANALYZER");
  add(P(0, 26.1, -78));
  // The dive, into a banked right turn between the towers.
  add(P(0, 16.5, -90));
  add(P(0.6, 7.7, -102));
  add(P(3, 5.4, -115));
  add(P(11, 5.9, -128));
  add(P(22, 7.1, -137));
  add(P(31, 8.1, -151));
  add(P(33, 8.3, -166), "DIAGNOSTICS");
  add(P(30, 7.7, -181));
  add(P(21, 6.3, -194));
  add(P(11, 5.5, -205));
  add(P(LOOP.x, LOOP.bottom, -216), "SAARTHI");
  add(P(LOOP.x, LOOP.bottom, LOOP.z), "LOOP_IN");
  for (const p of loopPoints()) add(p);
  add(P(LOOP.x + LOOP.drift, LOOP.bottom, LOOP.z), "LOOP_OUT");
  add(P(LOOP.x + LOOP.drift, LOOP.bottom + 0.4, -242));
  // Up over a ridge.
  add(P(14, 10.9, -258));
  add(P(14, 17.5, -272), "NOTEBOOK");
  add(P(14, 11.5, -287));
  // Down into the sandbox tube.
  add(P(12, 5.5, -302));
  add(P(8, 4.9, -317), "SANDBOX");
  add(P(4, 4.9, -333));
  add(P(0, 5.1, -349), "TUNNEL_OUT");
  // The last turn, climbing, to VERIFIED.
  add(P(-8, 6.7, -364));
  add(P(-20, 8.9, -375));
  add(P(-31, 10.3, -388));
  add(P(-35, 10.5, -404));
  add(P(-33, 9.5, -419));
  add(P(-29.5, 8.7, -433), "VERIFIED");
  add(P(-27.5, 8.6, -447));
  add(P(-26.5, 8.6, -460));
  return { points, marks };
}

/** Rotate `v` around the unit axis `k` by `angle` (Rodrigues). */
function rotateAround(v: Vector3, k: Vector3, angle: number): Vector3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const cross = new Vector3().crossVectors(k, v);
  const dot = k.dot(v);
  return v
    .clone()
    .multiplyScalar(c)
    .add(cross.multiplyScalar(s))
    .add(k.clone().multiplyScalar(dot * (1 - c)));
}

export function buildFlightPath(spacing = 0.5): FlightPath {
  const { points, marks } = controlPoints();
  const curve = new CatmullRomCurve3(points, false, "centripetal");
  curve.arcLengthDivisions = 6000;
  const length = curve.getLength();
  const count = Math.ceil(length / spacing) + 1;
  const step = length / (count - 1);
  const pos = new Float32Array(count * 3);
  const tan = new Float32Array(count * 3);
  const up = new Float32Array(count * 3);

  const ps: Vector3[] = [];
  const ts: Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1);
    ps.push(curve.getPointAt(u));
    ts.push(curve.getTangentAt(u).normalize());
  }

  // Arc length where the curve passes a control point (Catmull-Rom passes through each).
  const lengths = curve.getLengths();
  const arcAt = (index: number) => {
    const x = (index / (points.length - 1)) * (lengths.length - 1);
    const i = Math.min(lengths.length - 2, Math.floor(x));
    return lengths[i] + (lengths[i + 1] - lengths[i]) * (x - i);
  };
  const stops = ["LANGUAGES", "ANALYZER", "DIAGNOSTICS", "SAARTHI", "NOTEBOOK", "SANDBOX", "VERIFIED"].map((m) => arcAt(marks[m]));
  const loop: [number, number] = [arcAt(marks.LOOP_IN), arcAt(marks.LOOP_OUT)];
  const tunnel: [number, number] = [arcAt(marks.SANDBOX) + 1, arcAt(marks.TUNNEL_OUT)];

  // Upright everywhere: the world's up, made perpendicular to the direction of travel.
  const rs: Vector3[] = ts.map((t) => new Vector3(0, 1, 0).addScaledVector(t, -t.y).normalize());
  // Through the loop the path turns vertical, where the world's up says nothing: carry the frame
  // round with a rotation-minimising frame (double reflection) instead. The loop drifts sideways,
  // so that frame comes out slightly rolled; the roll is spread over the loop, and the flyer
  // leaves it exactly upright.
  const margin = Math.round(4 / step);
  const i0 = Math.max(0, Math.floor(loop[0] / step) - margin);
  const i1 = Math.min(count - 1, Math.ceil(loop[1] / step) + margin);
  const carried: Vector3[] = [rs[i0].clone()];
  for (let i = i0; i < i1; i++) {
    const r = carried[i - i0];
    const v1 = new Vector3().subVectors(ps[i + 1], ps[i]);
    const c1 = v1.dot(v1);
    if (c1 < 1e-12) {
      carried.push(r.clone());
      continue;
    }
    const rL = r.clone().addScaledVector(v1, (-2 / c1) * v1.dot(r));
    const tL = ts[i].clone().addScaledVector(v1, (-2 / c1) * v1.dot(ts[i]));
    const v2 = new Vector3().subVectors(ts[i + 1], tL);
    const c2 = v2.dot(v2);
    carried.push((c2 < 1e-12 ? rL : rL.addScaledVector(v2, (-2 / c2) * v2.dot(rL))).normalize());
  }
  const out = carried[carried.length - 1];
  const twist = Math.atan2(ts[i1].dot(new Vector3().crossVectors(out, rs[i1])), out.dot(rs[i1]));
  for (let i = i0; i <= i1; i++) {
    rs[i] = rotateAround(carried[i - i0], ts[i], twist * smootherstep((i - i0) / (i1 - i0))).normalize();
  }

  // Banking: into flat turns only (not on steep climbs or dives, not in the loop), eased in and out.
  const raw = new Float32Array(count);
  for (let i = 0; i < count - 1; i++) {
    const a = ts[i];
    const b = ts[i + 1];
    const turn = (a.x * b.z - a.z * b.x) / step; // signed horizontal curvature (left turn < 0)
    const s = i * step;
    const flat = Math.min(1, Math.max(0, (0.55 - Math.abs(a.y)) / 0.3));
    const inLoop = s > loop[0] - 4 && s < loop[1] + 4;
    raw[i] = inLoop ? 0 : Math.max(-0.85, Math.min(0.85, turn * 18)) * flat;
  }
  const bank = new Float32Array(count);
  const half = Math.round(9 / step);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(count - 1, i + half); j++) {
      sum += raw[j];
      n++;
    }
    bank[i] = sum / n;
  }

  for (let i = 0; i < count; i++) {
    const u = rotateAround(rs[i], ts[i], bank[i]).normalize();
    pos.set([ps[i].x, ps[i].y, ps[i].z], i * 3);
    tan.set([ts[i].x, ts[i].y, ts[i].z], i * 3);
    up.set([u.x, u.y, u.z], i * 3);
  }
  return { length, count, step, pos, tan, up, stops, loop, tunnel };
}

export function newFrame(): PathFrame {
  return { pos: new Vector3(), tan: new Vector3(), up: new Vector3() };
}

/** The frame at arc length `s` (clamped to the path), written into `out`. */
export function frameAt(path: FlightPath, s: number, out: PathFrame = newFrame()): PathFrame {
  const x = Math.min(path.count - 1, Math.max(0, s / path.step));
  const i = Math.min(path.count - 2, Math.floor(x));
  const f = x - i;
  const lerp = (arr: Float32Array, v: Vector3) =>
    v.set(
      arr[i * 3] + (arr[i * 3 + 3] - arr[i * 3]) * f,
      arr[i * 3 + 1] + (arr[i * 3 + 4] - arr[i * 3 + 1]) * f,
      arr[i * 3 + 2] + (arr[i * 3 + 5] - arr[i * 3 + 2]) * f,
    );
  lerp(path.pos, out.pos);
  lerp(path.tan, out.tan).normalize();
  lerp(path.up, out.up);
  // Keep up exactly perpendicular to the direction of travel.
  out.up.addScaledVector(out.tan, -out.up.dot(out.tan)).normalize();
  return out;
}

/**
 * Where the scroll puts Saarthi. The flight is six legs (stop to stop); each
 * takes `fly` of its share of the scroll and Saarthi hovers at the next stop
 * for the rest. Within a leg the speed follows the height: slow at the top of
 * a climb, fast in a dive (from the height fallen below the leg's highest
 * point), starting and stopping gently.
 */
export function flightSchedule(path: FlightPath, fly = 0.75): (t: number) => { s: number; leg: number; p: number } {
  const legs = path.stops.slice(0, -1).map((from, i) => legMap(path, from, path.stops[i + 1]));
  const count = legs.length;
  return (t: number) => {
    const x = Math.min(1, Math.max(0, t)) * count;
    const leg = Math.min(count - 1, Math.floor(x));
    const u = x - leg;
    const p = Math.min(1, u / fly);
    return { s: legs[leg](p), leg, p };
  };
}

function legMap(path: FlightPath, from: number, to: number): (p: number) => number {
  const steps = 200;
  const ds = (to - from) / steps;
  const height = (s: number) => {
    const x = Math.min(path.count - 1, Math.max(0, s / path.step));
    const i = Math.min(path.count - 2, Math.floor(x));
    return path.pos[i * 3 + 1] + (path.pos[i * 3 + 4] - path.pos[i * 3 + 1]) * (x - i);
  };
  let top = -Infinity;
  for (let k = 0; k <= steps; k++) top = Math.max(top, height(from + k * ds));
  const time = new Float64Array(steps + 1);
  for (let k = 1; k <= steps; k++) {
    const v = Math.sqrt(1 + 0.12 * Math.max(0, top - height(from + (k - 0.5) * ds)));
    time[k] = time[k - 1] + ds / v;
  }
  const total = time[steps];
  return (p: number) => {
    const target = smootherstep(p) * total;
    let lo = 0;
    let hi = steps;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (time[mid] < target) lo = mid;
      else hi = mid;
    }
    const span = time[hi] - time[lo];
    const f = span > 0 ? (target - time[lo]) / span : 0;
    return from + (lo + f) * ds;
  };
}

/** The stop Saarthi is at or last passed (index into the stops). */
export function stopIndex(path: FlightPath, s: number): number {
  let index = 0;
  for (let i = 0; i < path.stops.length; i++) if (s >= path.stops[i] - 1.5) index = i;
  return index;
}

/** A small seeded random generator (mulberry32), so the city is the same every time. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
