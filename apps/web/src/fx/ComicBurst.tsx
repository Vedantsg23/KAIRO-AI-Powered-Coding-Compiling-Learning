import { type CSSProperties } from "react";
import { burstPoints } from "./coaster";

export type ComicTone = "info" | "warn" | "danger" | "ai" | "brand";

export const TONE_COLOR: Record<ComicTone, string> = {
  info: "var(--cd-info)",
  warn: "var(--cd-warn)",
  danger: "var(--cd-danger)",
  ai: "var(--cd-ai)",
  brand: "var(--cd-brand)",
};

/** How wide a burst must be for its word (SVG units, at size 1). */
export const burstWidth = (word: string, size = 1) => Math.max(92, word.length * 17 + 34) * size;

/**
 * A comic "sound" burst as its own little SVG: a jagged star in a signal
 * colour with a hard shadow and the word in the comic face. Decorative.
 */
export function ComicBurst({ word, tone = "brand", size = 1, seed = 7, className = "" }: { word: string; tone?: ComicTone; size?: number; seed?: number; className?: string }) {
  const width = burstWidth(word, size);
  const height = 68 * size;
  const pad = 10;
  return (
    <svg
      className={`k-burst-svg ${className}`}
      width={width + pad * 2}
      height={height + pad * 2}
      viewBox={`${-width / 2 - pad} ${-height / 2 - pad} ${width + pad * 2} ${height + pad * 2}`}
      style={{ "--tone": TONE_COLOR[tone] } as CSSProperties}
      aria-hidden
    >
      <polygon className="k-burst-shadow" points={burstPoints(width / 2, height / 2, 13, seed)} transform="translate(5 5)" />
      <polygon className="k-burst-star" points={burstPoints(width / 2, height / 2, 13, seed)} />
      <text className="k-burst-word" textAnchor="middle" dominantBaseline="central" y={1} style={{ fontSize: 27 * size }}>
        {word}
      </text>
    </svg>
  );
}

/**
 * The KAIRO coaster's cart: your code on wheels (a green shell with a little
 * editor screen and a status lamp). Drawn with its wheels on the rail at
 * 0,0, heading right; place it with a translate and rotate.
 */
export function CoasterCart({ lamp = "var(--cd-brand)" }: { lamp?: string }) {
  return (
    <>
      <circle cx={-15} cy={-6} r={6.5} className="k-coaster-wheel" />
      <circle cx={15} cy={-6} r={6.5} className="k-coaster-wheel" />
      <path d="M-30 -13 L30 -13 L27 -40 Q26 -45 21 -45 L-21 -45 Q-26 -45 -27 -40 Z" className="k-coaster-shell" />
      <rect x={-20} y={-40} width={34} height={20} rx={3} className="k-coaster-screen" />
      <rect x={-16} y={-35} width={14} height={3} rx={1.5} className="k-coaster-code k-coaster-code-a" />
      <rect x={-16} y={-29} width={22} height={3} rx={1.5} className="k-coaster-code k-coaster-code-b" />
      <rect x={-12} y={-23.5} width={10} height={3} rx={1.5} className="k-coaster-code k-coaster-code-c" />
      <circle cx={21.5} cy={-33} r={3.6} className="k-coaster-lamp" style={{ "--tone": lamp } as CSSProperties} />
    </>
  );
}

/** Speed lines behind the cart (fade them in with the speed). */
export function SpeedLines() {
  return (
    <>
      <line x1={-38} y1={-34} x2={-84} y2={-34} />
      <line x1={-44} y1={-23} x2={-106} y2={-23} />
      <line x1={-38} y1={-12} x2={-78} y2={-12} />
    </>
  );
}
