import { useCallback, useEffect, useState } from "react";
import { load, save } from "../lib/storage";

/**
 * Simple view (the default) keeps every feature (the editor, Run and Stop, the
 * output, Problems with Explain and Fix, Saarthi, the explorer rail, the
 * notebook and extensions) but shows fewer buttons: the side panel starts
 * closed, and the build chip, command palette chip, shortcuts button and code
 * metrics card wait in "All tools". Saarthi's three-step card replaces the
 * longer capability list. A student's own panel choices are kept either way.
 */
export type UiMode = "simple" | "full";

export const UI_MODE_KEY = "k.mode";

export function loadUiMode(): UiMode {
  return load<UiMode>(UI_MODE_KEY, "simple") === "full" ? "full" : "simple";
}

export function useUiMode(): [UiMode, (mode: UiMode) => void, () => void] {
  const [mode, setMode] = useState<UiMode>(loadUiMode);
  useEffect(() => void save(UI_MODE_KEY, mode), [mode]);
  const toggle = useCallback(() => setMode((m) => (m === "simple" ? "full" : "simple")), []);
  return [mode, setMode, toggle];
}
