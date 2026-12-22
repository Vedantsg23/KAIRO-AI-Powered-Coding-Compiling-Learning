import { type CSSProperties } from "react";
import { burstPoints } from "./motion";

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
