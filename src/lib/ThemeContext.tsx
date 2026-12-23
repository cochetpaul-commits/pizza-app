"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

type ThemeMode = "auto" | "light" | "dark";

type ThemeContextType = {
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
  isDark: boolean;
};

const ThemeContext = createContext<ThemeContextType>({
  mode: "auto",
  setMode: () => {},
  isDark: false,
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(() => {
    if (typeof window === "undefined") return "auto";
    // Dans un cadre posé sur un autre site (page /reserver), le navigateur peut refuser le stockage : lire lève alors une erreur
    try {
      const saved = localStorage.getItem("theme-mode") as ThemeMode | null;
      return saved && ["auto", "light", "dark"].includes(saved) ? saved : "auto";
    } catch { return "auto"; }
  });
  const [systemDark, setSystemDark] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  });

  // Listen to system preference changes
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // Apply theme to <html>
  useEffect(() => {
    const html = document.documentElement;
    if (mode === "auto") {
      html.removeAttribute("data-theme");
    } else {
      html.setAttribute("data-theme", mode);
    }
  }, [mode]);

  const setMode = useCallback((m: ThemeMode) => {
    setModeState(m);
    try { localStorage.setItem("theme-mode", m); } catch { /* stockage refusé : le choix vaut pour cette visite */ }
  }, []);

  const isDark = mode === "dark" || (mode === "auto" && systemDark);

  // Valeur stable pour les consommateurs
  const value = useMemo(() => ({ mode, setMode, isDark }), [mode, setMode, isDark]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}
