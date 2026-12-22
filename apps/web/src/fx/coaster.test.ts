import { describe, expect, it } from "vitest";
import { buildTrack, burstPoints, hermite, loopSegments, pointAt, rideMap, rideTarget, springStep } from "./coaster";

const hill = () => [hermite({ x: 0, y: 200, a: 0 }, { x: 100, y: 50, a: 0 }), hermite({ x: 100, y: 50, a: 0 }, { x: 200, y: 200, a: 0 })];

describe("the coaster track", () => {
  it("is continuous and measured: samples start at 0 and grow with the arc length", () => {
    const track = buildTrack(hill());
    expect(track.samples[0]).toMatchObject({ x: 0, y: 200, s: 0 });
    expect(track.marks).toHaveLength(3);
    expect(track.marks[0]).toBe(0);
    expect(track.marks[2]).toBeCloseTo(track.length);
    // Symmetric hill: the crest is half way.
    expect(track.marks[1]).toBeCloseTo(track.length / 2, 3);
    for (let i = 1; i < track.samples.length; i++) expect(track.samples[i].s).toBeGreaterThan(track.samples[i - 1].s);
    // Longer than the straight line between its ends, shorter than going straight up and down.
    expect(track.length).toBeGreaterThan(200);
    expect(track.length).toBeLessThan(500);
    expect(track.d.startsWith("M0 200 C")).toBe(true);
  });

  it("knows where it is and which way it heads, all the way round a loop", () => {
    const track = buildTrack(loopSegments({ x: 0, y: 0 }, 50));
    expect(track.length).toBeCloseTo(2 * Math.PI * 50, 0);
    const bottom = pointAt(track, 0);
    const right = pointAt(track, track.length / 4);
    const top = pointAt(track, track.length / 2);
    expect(bottom).toMatchObject({ x: 0, y: 50, loop: true });
    expect(bottom.angle).toBeCloseTo(0);
    expect(right.x).toBeCloseTo(50, 0);
    expect(right.angle).toBeCloseTo(-90, 0); // going up
    expect(top.y).toBeCloseTo(-50, 0);
    expect(Math.abs(top.angle)).toBeCloseTo(180, 0); // upside down, heading left
    // Clamped at both ends.
    expect(pointAt(track, -10)).toEqual(track.samples[0]);
    expect(pointAt(track, track.length + 10)).toEqual(track.samples[track.samples.length - 1]);
  });

  it("rides like a coaster: slow over the crest, fast in the dip, stopping at the stops", () => {
    const track = buildTrack(hill());
    const map = rideMap(track, 0, track.length);
    expect(map(0)).toBeCloseTo(0);
    expect(map(1)).toBeCloseTo(track.length);
    // Monotonic.
    let last = -1;
    for (let p = 0; p <= 1; p += 0.02) {
      const s = map(p);
      expect(s).toBeGreaterThanOrEqual(last);
      last = s;
    }
    // Without the start/stop easing, the same time slice covers more track low down than at the crest.
    const linear = rideMap(track, 0, track.length, 160, (p) => p);
    const nearCrest = linear(0.52) - linear(0.48);
    const nearBottom = linear(0.98) - linear(0.94);
    expect(nearBottom).toBeGreaterThan(nearCrest * 1.5);
    // A ride that goes nowhere stays put.
    expect(rideMap(track, 30, 30)(0.7)).toBe(30);
  });

  it("maps the tour's scroll to a leg of the ride: ride to the stop, then wait there", () => {
    expect(rideTarget(0, 7)).toEqual({ from: 0, to: 0, p: 1 });
    expect(rideTarget(0.1, 7)).toEqual({ from: 0, to: 0, p: 1 }); // the first stop owns the start
    const riding = rideTarget(2.2 / 7, 7);
    expect(riding.from).toBe(1);
    expect(riding.to).toBe(2);
    expect(riding.p).toBeCloseTo(0.2 / 0.55);
    expect(rideTarget(2.75 / 7, 7)).toEqual({ from: 2, to: 2, p: 1 }); // where the stepper jumps to
    expect(rideTarget(1, 7)).toEqual({ from: 6, to: 6, p: 1 });
    expect(rideTarget(1.4, 7)).toEqual({ from: 6, to: 6, p: 1 });
  });

  it("follows with a spring that settles without overshooting much", () => {
    let state = { pos: 0, vel: 0 };
    let peak = 0;
    for (let i = 0; i < 120; i++) {
      state = springStep(state.pos, state.vel, 100, 1 / 60);
      peak = Math.max(peak, state.pos);
    }
    expect(state.pos).toBeCloseTo(100, 0);
    expect(peak).toBeLessThan(104);
  });

  it("draws comic bursts as jagged stars, the same for the same seed", () => {
    const a = burstPoints(60, 30, 12, 4);
    expect(a.split(" ")).toHaveLength(24);
    expect(burstPoints(60, 30, 12, 4)).toBe(a);
    expect(burstPoints(60, 30, 12, 5)).not.toBe(a);
    for (const pair of a.split(" ")) {
      const [x, y] = pair.split(",").map(Number);
      expect(Math.abs(x)).toBeLessThanOrEqual(60);
      expect(Math.abs(y)).toBeLessThanOrEqual(30);
    }
  });
});
