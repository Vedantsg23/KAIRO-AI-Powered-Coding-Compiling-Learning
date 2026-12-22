import { describe, expect, it } from "vitest";
import { burstPoints, smootherstep, springStep } from "./motion";

describe("motion helpers", () => {
  it("eases from 0 to 1 without going backwards", () => {
    expect(smootherstep(0)).toBe(0);
    expect(smootherstep(1)).toBe(1);
    expect(smootherstep(0.5)).toBeCloseTo(0.5, 10);
    expect(smootherstep(-1)).toBe(0);
    expect(smootherstep(2)).toBe(1);
    let last = 0;
    for (let t = 0; t <= 1; t += 0.01) {
      expect(smootherstep(t)).toBeGreaterThanOrEqual(last);
      last = smootherstep(t);
    }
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
