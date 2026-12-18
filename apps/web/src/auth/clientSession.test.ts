import { describe, expect, it } from "vitest";
import { clientSessionId } from "../lib/clientSession";

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe("clientSessionId", () => {
  it("creates an id once and reuses it", () => {
    const s = memory();
    const a = clientSessionId(s);
    expect(a.length).toBeGreaterThanOrEqual(8);
    expect(clientSessionId(s)).toBe(a);
  });
  it("replaces a too-short stored value", () => {
    const s = memory();
    s.setItem("platform.clientSessionId", "x");
    expect(clientSessionId(s)).not.toBe("x");
  });
});
