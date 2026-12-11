import { createContext, useContext, useLayoutEffect, useMemo, type ReactNode } from "react";
import { usePreferences, type ThemePreference } from "./usePreferences";
import { useNightModeActive } from "./useNightMode";
import type { NightModePreference } from "@/lib/nightMode";

interface ThemeContextValue {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  nightMode: NightModePreference;
  setNightMode: (mode: NightModePreference) => void;
  /** Night palette is on right now (always dark, whatever `theme` says). */
  nightActive: boolean;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyTheme(dark: boolean, night: boolean) {
  // Night is a variant of dark: its tokens override .dark, so it needs both.
  document.documentElement.classList.toggle("dark", dark || night);
  document.documentElement.classList.toggle("night", night);
  // Keep browser/status-bar chrome (theme-color meta) in sync with the
  // resolved --background token instead of a hardcoded hex.
  const meta = document.querySelector('meta[name="theme-color"]');
  const background = getComputedStyle(document.documentElement).getPropertyValue("--background").trim();
  if (meta && background) meta.setAttribute("content", `hsl(${background})`);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { prefs, setPrefs } = usePreferences();
  const theme = prefs.theme;
  const nightMode = prefs.nightMode;
  const nightActive = useNightModeActive(nightMode);

  useLayoutEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    applyTheme(theme === "dark" || (theme === "system" && media.matches), nightActive);
    if (theme !== "system") return;
    const onChange = (e: MediaQueryListEvent) => applyTheme(e.matches, nightActive);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme, nightActive]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme: (next) => setPrefs({ theme: next }),
      nightMode,
      setNightMode: (next) => setPrefs({ nightMode: next }),
      nightActive,
    }),
    [theme, nightMode, nightActive, setPrefs],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
