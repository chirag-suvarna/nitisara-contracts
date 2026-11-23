"use client";

import { useEffect, useState } from "react";

export const THEME_KEY = "cg-theme";
export type ThemeChoice = "light" | "dark" | "system";

export function readThemeChoice(): ThemeChoice {
  try {
    const mode = localStorage.getItem(THEME_KEY);
    if (mode === "light" || mode === "dark") return mode;
  } catch {
    return "system";
  }
  return "system";
}

export function applyThemeChoice(choice: ThemeChoice): void {
  const content = choice === "dark" ? "dark" : choice === "light" ? "light" : "light dark";
  document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", content);
  try {
    if (choice === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    /* private mode */
  }
}

function resolvedTheme(choice: ThemeChoice, prefersDark: boolean): "light" | "dark" {
  if (choice === "dark") return "dark";
  if (choice === "light") return "light";
  return prefersDark ? "dark" : "light";
}

export function useTheme(): {
  choice: ThemeChoice;
  resolved: "light" | "dark";
  choose: (choice: ThemeChoice) => void;
} {
  const [choice, setChoice] = useState<ThemeChoice>("system");
  const [resolved, setResolved] = useState<"light" | "dark">("light");

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      const next = readThemeChoice();
      setChoice(next);
      setResolved(resolvedTheme(next, media.matches));
    };
    sync();
    media.addEventListener("change", sync);
    window.addEventListener("storage", sync);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const choose = (next: ThemeChoice) => {
    applyThemeChoice(next);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    setChoice(next);
    setResolved(resolvedTheme(next, media.matches));
  };

  return { choice, resolved, choose };
}
