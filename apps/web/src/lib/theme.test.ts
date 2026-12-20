import { afterEach, describe, expect, it, vi } from "vitest";
import { applyTheme, onThemeChange, readPref, resolveTheme, setPref, THEME_KEY } from "./theme";

afterEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove("dark");
});

describe("theme", () => {
  it("resolves system to the OS setting", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("reads only valid stored preferences and survives a throwing storage", () => {
    expect(readPref({ getItem: () => "dark" })).toBe("dark");
    expect(readPref({ getItem: () => "purple" })).toBe("system");
    expect(readPref({ getItem: () => { throw new Error("denied"); } })).toBe("system");
  });

  it("stores the choice, toggles the class and notifies listeners", () => {
    const seen: string[] = [];
    const stop = onThemeChange((t) => seen.push(t));
    setPref("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    setPref("system");
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
    stop();
    applyTheme("dark");
    expect(seen).toEqual(["light", "dark", "light"]);
  });

  it("follows the OS for system when matchMedia reports dark", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {} }));
    applyTheme("system");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    vi.unstubAllGlobals();
  });
});
