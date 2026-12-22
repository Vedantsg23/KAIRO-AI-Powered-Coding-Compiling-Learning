/**
 * Small motion helpers shared by the comic layer and Saarthi's flight: an
 * easing curve, a spring that follows the scroll, and the jagged comic
 * "burst" shape. Pure functions, no DOM.
 */

/** Eases in and out with zero speed and acceleration at both ends. */
export const smootherstep = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (6 * x - 15) + 10);
};

/** A critically damped spring step: moves `pos` toward `target`, returns the new position and velocity. */
export function springStep(pos: number, vel: number, target: number, dt: number, stiffness = 95): { pos: number; vel: number } {
  const damping = 2 * Math.sqrt(stiffness);
  const accel = stiffness * (target - pos) - damping * vel;
  const v = vel + accel * dt;
  return { pos: pos + v * dt, vel: v };
}

const f = (n: number) => Number(n.toFixed(2));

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
