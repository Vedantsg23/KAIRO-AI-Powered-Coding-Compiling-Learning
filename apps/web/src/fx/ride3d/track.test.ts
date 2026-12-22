import { describe, expect, it } from "vitest";
import { buildRideTrack, frameAt, rideSchedule, seeded, stationIndex } from "./track";

const track = buildRideTrack();

describe("the 3D coaster's track", () => {
  it("is one long ride with seven stations in order", () => {
    expect(track.length).toBeGreaterThan(450);
    expect(track.length).toBeLessThan(800);
    expect(track.stations).toHaveLength(7);
    for (let i = 1; i < 7; i++) expect(track.stations[i]).toBeGreaterThan(track.stations[i - 1] + 25);
    expect(track.loop[0]).toBeGreaterThan(track.stations[3]); // the loop comes after EXPLAIN...
    expect(track.loop[1]).toBeLessThan(track.stations[4]); // ...and before FIX
    expect(track.tunnel[0]).toBeGreaterThan(track.stations[5]);
  });

  it("keeps up perpendicular to the direction of travel, upright at the stations", () => {
    for (let s = 0; s < track.length; s += 3.7) {
      const f = frameAt(track, s);
      expect(Math.abs(f.up.dot(f.tan))).toBeLessThan(1e-5);
      expect(f.up.length()).toBeCloseTo(1, 5);
    }
    for (const s of track.stations) expect(frameAt(track, s).up.y).toBeGreaterThan(0.9);
  });

  it("turns the rider upside down at the top of the loop and upright again after it", () => {
    let lowest = 1;
    let highest = -Infinity;
    for (let s = track.loop[0]; s <= track.loop[1]; s += 0.25) {
      const f = frameAt(track, s);
      lowest = Math.min(lowest, f.up.y);
      highest = Math.max(highest, f.pos.y);
    }
    expect(lowest).toBeLessThan(-0.95);
    expect(highest).toBeGreaterThan(22);
    expect(frameAt(track, track.loop[1] + 6).up.y).toBeGreaterThan(0.95);
  });

  it("banks into the flat turns (into the turn, at most about 50 degrees)", () => {
    let most = 0;
    for (let s = track.stations[1] + 40; s < track.stations[3]; s += 1) {
      const f = frameAt(track, s);
      most = Math.max(most, Math.acos(Math.min(1, f.up.y)));
    }
    expect(most).toBeGreaterThan(0.25);
    expect(most).toBeLessThan(0.95);
    // After the drop the track turns right (towards +x), then back left: the rider leans into each turn.
    expect(frameAt(track, track.stations[1] + 52).up.x).toBeGreaterThan(0.1);
    expect(frameAt(track, track.stations[2] + 15).up.x).toBeLessThan(-0.1);
  });

  it("goes from station to station with the scroll, slow over crests and fast in dips", () => {
    const at = rideSchedule(track);
    expect(at(0).s).toBeCloseTo(track.stations[0], 5);
    expect(at(1).s).toBeCloseTo(track.stations[6], 5);
    // A leg takes 3/4 of its share; the cart then waits at the next station.
    expect(at((1 + 0.8) / 6).s).toBeCloseTo(track.stations[2], 5);
    expect(at((1 + 0.95) / 6).s).toBeCloseTo(track.stations[2], 5);
    // Never backwards as the page scrolls down.
    let last = -1;
    for (let t = 0; t <= 1; t += 0.002) {
      const { s } = at(t);
      expect(s).toBeGreaterThanOrEqual(last - 1e-6);
      last = s;
    }
    // ANALYZE → DIAGNOSE starts at the crest: the first tenth of the leg's time covers less track than the middle tenth.
    const leg = (p: number) => at((1 + p * 0.75) / 6).s;
    expect(leg(0.1) - leg(0)).toBeLessThan(leg(0.55) - leg(0.45));
  });

  it("names the station the rider is at or has passed", () => {
    expect(stationIndex(track, 0)).toBe(0);
    expect(stationIndex(track, track.stations[3] + 5)).toBe(3);
    expect(stationIndex(track, track.length)).toBe(6);
  });

  it("builds the same city every time", () => {
    const a = seeded(7);
    const b = seeded(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
