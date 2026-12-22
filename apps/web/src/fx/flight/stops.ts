import type { ComicTone } from "../ComicBurst";

/**
 * The seven features Saarthi flies through on the entry page, in order: the
 * name on the stop's sign, its comic "sound" and its colour. Shared by the
 * 3D scene (the signs and rings) and the page (captions and buttons); kept
 * apart from them so the page can read it without loading three.js.
 */
export interface FlightStop {
  key: string;
  word: string;
  tone: ComicTone;
}

export const FLIGHT_STOPS: readonly FlightStop[] = [
  { key: "LANGUAGES", word: "44 + WEB", tone: "info" },
  { key: "ANALYZER", word: "ZAP!", tone: "brand" },
  { key: "DIAGNOSTICS", word: "BZZT!", tone: "danger" },
  { key: "SAARTHI", word: "AHA!", tone: "ai" },
  { key: "NOTEBOOK", word: "RUN ALL!", tone: "warn" },
  { key: "SANDBOX", word: "LOCKED!", tone: "info" },
  { key: "VERIFIED", word: "DING! ✓", tone: "brand" },
];
