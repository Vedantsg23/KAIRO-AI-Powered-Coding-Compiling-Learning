import { describe, expect, it } from "vitest";
import { buildFlightPath, flightSchedule, frameAt, seeded, stopIndex } from "./path";

const path = buildFlightPath();

describe("Saarthi's flight path", () => {
  it("is one long flight with seven stops in order", () => {
    expect(path.length).toBeGreaterThan(450);
    expect(path.length).toBeLessThan(800);
    expect(path.stops).toHaveLength(7);
    for (let i = 1; i < 7; i++) expect(path.stops[i]).toBeGreaterThan(path.stops[i - 1] + 25);
    expect(path.loop[0]).toBeGreaterThan(path.stops[3]); // the loop comes after SAARTHI...
    expect(path.loop[1]).toBeLessThan(path.stops[4]); // ...and before NOTEBOOK
    expect(path.tunnel[0]).toBeGreaterThan(path.stops[5]); // the sandbox tube starts at SANDBOX
  });

  it("flies above the ground the whole way", () => {
    for (let s = 0; s < path.length; s += 2) expect(frameAt(path, s).pos.y).toBeGreaterThan(4);
  });

  it("keeps up perpendicular to the direction of travel, upright at the stops", () => {
    for (let s = 0; s < path.length; s += 3.7) {
      const f = frameAt(path, s);
      expect(Math.abs(f.up.dot(f.tan))).toBeLessThan(1e-5);
      expect(f.up.length()).toBeCloseTo(1, 5);
    }
    for (const s of path.stops) expect(frameAt(path, s).up.y).toBeGreaterThan(0.9);
  });

  it("turns upside down at the top of the loop and upright again after it", () => {
    let lowest = 1;
    let highest = -Infinity;
    for (let s = path.loop[0]; s <= path.loop[1]; s += 0.25) {
      const f = frameAt(path, s);
      lowest = Math.min(lowest, f.up.y);
      highest = Math.max(highest, f.pos.y);
    }
    expect(lowest).toBeLessThan(-0.95);
    expect(highest).toBeGreaterThan(24);
    expect(frameAt(path, path.loop[1] + 6).up.y).toBeGreaterThan(0.95);
  });

  it("banks into the flat turns (into the turn, at most about 50 degrees)", () => {
    let most = 0;
    for (let s = path.stops[1] + 40; s < path.stops[3]; s += 1) {
      const f = frameAt(path, s);
      most = Math.max(most, Math.acos(Math.min(1, f.up.y)));
    }
    expect(most).toBeGreaterThan(0.25);
    expect(most).toBeLessThan(0.95);
    // After the dive the flight turns right (towards +x), then back left: Saarthi leans into each turn.
    expect(frameAt(path, path.stops[1] + 52).up.x).toBeGreaterThan(0.1);
    expect(frameAt(path, path.stops[2] + 15).up.x).toBeLessThan(-0.1);
  });

  it("goes from stop to stop with the scroll, slow at the top of a climb and fast in a dive", () => {
    const at = flightSchedule(path);
    expect(at(0).s).toBeCloseTo(path.stops[0], 5);
    expect(at(1).s).toBeCloseTo(path.stops[6], 5);
    // A leg takes 3/4 of its share; Saarthi then hovers at the next stop.
    expect(at((1 + 0.8) / 6).s).toBeCloseTo(path.stops[2], 5);
    expect(at((1 + 0.95) / 6).s).toBeCloseTo(path.stops[2], 5);
    // Never backwards as the page scrolls down.
    let last = -1;
    for (let t = 0; t <= 1; t += 0.002) {
      const { s } = at(t);
      expect(s).toBeGreaterThanOrEqual(last - 1e-6);
      last = s;
    }
    // ANALYZER → DIAGNOSTICS starts at the top: the first tenth of the leg's time covers less path than the middle tenth.
    const leg = (p: number) => at((1 + p * 0.75) / 6).s;
    expect(leg(0.1) - leg(0)).toBeLessThan(leg(0.55) - leg(0.45));
  });

  it("names the stop Saarthi is at or has passed", () => {
    expect(stopIndex(path, 0)).toBe(0);
    expect(stopIndex(path, path.stops[3] + 5)).toBe(3);
    expect(stopIndex(path, path.length)).toBe(6);
  });

  it("builds the same city every time", () => {
    const a = seeded(7);
    const b = seeded(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
