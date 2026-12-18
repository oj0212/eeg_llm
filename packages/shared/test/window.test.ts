import { describe, expect, it } from "vitest";
import { effectiveWindow, latePenaltyPct, phaseAt } from "../src/window.js";
import { Extension, TimeWindow } from "../src/schema.js";

const H = 60 * 60 * 1000;
const D = 24 * H;
const T0 = Date.UTC(2027, 0, 10, 9, 0, 0);

describe("effectiveWindow", () => {
  it("defaults hardCloseAt to dueAt when absent", () => {
    expect(effectiveWindow({ availableFrom: T0, dueAt: T0 + D })).toEqual({
      availableFrom: T0,
      dueAt: T0 + D,
      hardCloseAt: T0 + D,
    });
  });

  it("keeps an explicit hardCloseAt", () => {
    expect(effectiveWindow({ availableFrom: T0, dueAt: T0 + D, hardCloseAt: T0 + 3 * D }).hardCloseAt).toBe(
      T0 + 3 * D,
    );
  });

  it("moves dueAt and preserves the late period length for an extension without its own hard close", () => {
    const w = effectiveWindow(
      { availableFrom: T0, dueAt: T0 + D, hardCloseAt: T0 + 3 * D },
      { dueAt: T0 + 5 * D, grantedBy: "admin" },
    );
    expect(w).toEqual({ availableFrom: T0, dueAt: T0 + 5 * D, hardCloseAt: T0 + 7 * D });
  });

  it("uses the extension's own hard close when given", () => {
    const w = effectiveWindow(
      { availableFrom: T0, dueAt: T0 + D },
      { dueAt: T0 + 2 * D, hardCloseAt: T0 + 10 * D, grantedBy: "admin" },
    );
    expect(w.hardCloseAt).toBe(T0 + 10 * D);
  });
});

describe("phaseAt boundaries (to the millisecond)", () => {
  const w = { availableFrom: T0, dueAt: T0 + D, hardCloseAt: T0 + 2 * D };
  it.each([
    [T0 - 1, "not_open"],
    [T0, "open"],
    [T0 + D, "open"],
    [T0 + D + 1, "late"],
    [T0 + 2 * D, "late"],
    [T0 + 2 * D + 1, "closed"],
  ] as const)("at %i is %s", (now, phase) => {
    expect(phaseAt(w, now)).toBe(phase);
  });

  it("with no late period goes straight from open to closed", () => {
    const tight = { availableFrom: T0, dueAt: T0 + D, hardCloseAt: T0 + D };
    expect(phaseAt(tight, T0 + D)).toBe("open");
    expect(phaseAt(tight, T0 + D + 1)).toBe("closed");
  });
});

describe("latePenaltyPct", () => {
  const w = { availableFrom: T0, dueAt: T0 + D, hardCloseAt: T0 + 10 * D };
  const policy = { penaltyPctPerDay: 10, maxPenaltyPct: 25 };

  it("is zero without a policy", () => {
    expect(latePenaltyPct(w, T0 + 3 * D, undefined)).toBe(0);
  });
  it("is zero on or before the due time", () => {
    expect(latePenaltyPct(w, T0 + D, policy)).toBe(0);
  });
  it("counts a started day as a full day", () => {
    expect(latePenaltyPct(w, T0 + D + 1, policy)).toBe(10);
    expect(latePenaltyPct(w, T0 + 2 * D, policy)).toBe(10);
    expect(latePenaltyPct(w, T0 + 2 * D + 1, policy)).toBe(20);
  });
  it("is capped at maxPenaltyPct", () => {
    expect(latePenaltyPct(w, T0 + 6 * D, policy)).toBe(25);
  });
});

describe("TimeWindow and Extension validation", () => {
  it("rejects dueAt before availableFrom", () => {
    expect(TimeWindow.safeParse({ availableFrom: T0, dueAt: T0 - 1 }).success).toBe(false);
  });
  it("rejects hardCloseAt before dueAt", () => {
    expect(TimeWindow.safeParse({ availableFrom: T0, dueAt: T0 + D, hardCloseAt: T0 }).success).toBe(false);
  });
  it("accepts a valid window", () => {
    expect(TimeWindow.safeParse({ availableFrom: T0, dueAt: T0 + D, hardCloseAt: T0 + D }).success).toBe(true);
  });
  it("rejects an extension whose hard close precedes its due time", () => {
    expect(Extension.safeParse({ dueAt: T0 + D, hardCloseAt: T0, grantedBy: "a" }).success).toBe(false);
  });
});
