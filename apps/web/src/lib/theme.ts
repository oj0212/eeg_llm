export type ThemePref = "light" | "dark" | "system";
export const THEME_KEY = "cndl-theme";

export function readPref(storage: Pick<Storage, "getItem"> | undefined = safeStorage()): ThemePref {
  try {
    const v = storage?.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export function resolveTheme(pref: ThemePref, systemDark: boolean): "light" | "dark" {
  return pref === "system" ? (systemDark ? "dark" : "light") : pref;
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

const listeners = new Set<(theme: "light" | "dark") => void>();
const media = () => (typeof matchMedia === "undefined" ? null : matchMedia("(prefers-color-scheme: dark)"));

export function currentTheme(): "light" | "dark" {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function applyTheme(pref: ThemePref) {
  const theme = resolveTheme(pref, media()?.matches ?? false);
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  listeners.forEach((l) => l(theme));
}

export function setPref(pref: ThemePref) {
  try {
    if (pref === "system") safeStorage()?.removeItem(THEME_KEY);
    else safeStorage()?.setItem(THEME_KEY, pref);
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  applyTheme(pref);
}

/** Calls back with the effective theme now and whenever it changes. */
export function onThemeChange(fn: (theme: "light" | "dark") => void): () => void {
  listeners.add(fn);
  fn(currentTheme());
  return () => listeners.delete(fn);
}

/** Follows the operating system while the preference is "system". */
export function watchSystemTheme() {
  media()?.addEventListener("change", () => {
    if (readPref() === "system") applyTheme("system");
  });
}
