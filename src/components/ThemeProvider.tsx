import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useState } from "react";
import { LOOKS, type Look, type Theme, themeCookie } from "../lib/theme";

interface ThemeControls extends Theme {
  setLook: (look: Look) => void;
  setHasMoreContrast: (hasMoreContrast: boolean) => void;
}

const ThemeContext = createContext<ThemeControls | null>(null);

export function useTheme(): ThemeControls {
  const theme = use(ThemeContext);
  if (!theme) throw new Error("useTheme needs a ThemeProvider above it");
  return theme;
}

/** Whether a letter means something to the element that has the keyboard. */
const takesLetters = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.closest("input, textarea, select, [role=menu]") !== null);

/** Draws the `<html>` element, so the first paint from the server already has the reader's theme. */
export function ThemeProvider({ initialTheme, children }: { initialTheme: Theme; children: ReactNode }) {
  const [theme, setTheme] = useState(initialTheme);

  const change = useCallback((next: Theme) => {
    setTheme(next);
    // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is missing in Firefox and older Safari.
    document.cookie = themeCookie(next);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const hasModifier = event.metaKey || event.ctrlKey || event.altKey;
      // An open list jumps to a letter, and says so by preventing the default.
      if (hasModifier || event.repeat || event.defaultPrevented || takesLetters(event.target)) return;
      // A browser that fills in a form sends key events without a key.
      if (event.key?.toLowerCase() !== "m") return;
      const next = LOOKS[(LOOKS.indexOf(theme.look) + 1) % LOOKS.length] ?? "auto";
      change({ ...theme, look: next });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [theme, change]);

  const controls = useMemo(
    () => ({
      ...theme,
      setLook: (look: Look) => change({ ...theme, look }),
      setHasMoreContrast: (hasMoreContrast: boolean) => change({ ...theme, hasMoreContrast }),
    }),
    [theme, change],
  );
  return (
    <ThemeContext value={controls}>
      <html lang="en" data-theme={theme.look} data-contrast={theme.hasMoreContrast ? "more" : "normal"}>
        {children}
      </html>
    </ThemeContext>
  );
}
