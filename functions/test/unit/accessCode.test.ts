import { describe, expect, it } from "vitest";
import {
  ROTATION_SECONDS,
  codeModeFor,
  newLabCode,
  newRotatingSecret,
  normalizeCode,
  rotatingCodeAt,
  secondsUntilRotation,
  verifyAccessCode,
} from "../../src/logic/accessCode.js";

const SECRET = "test-secret-please-ignore";
const T = Date.UTC(2027, 0, 10, 9, 0, 0); // aligned to a minute boundary
const MIN = 60_000;

describe("code generation", () => {
  it("makes 6-character lab codes without ambiguous characters", () => {
    for (let i = 0; i < 200; i++) expect(newLabCode()).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/);
  });
  it("makes distinct secrets", () => {
    expect(newRotatingSecret()).not.toBe(newRotatingSecret());
    expect(newRotatingSecret().length).toBeGreaterThanOrEqual(43);
  });
  it("gives a stable 6-digit code within one step and a new one in the next", () => {
    const a = rotatingCodeAt(SECRET, "a1", T);
    expect(a).toMatch(/^\d{6}$/);
    expect(rotatingCodeAt(SECRET, "a1", T + MIN - 1)).toBe(a);
    const codes = new Set(Array.from({ length: 20 }, (_, i) => rotatingCodeAt(SECRET, "a1", T + i * MIN)));
    expect(codes.size).toBeGreaterThan(15);
  });
  it("gives different codes for different assignments and secrets", () => {
    expect(rotatingCodeAt(SECRET, "a1", T)).not.toBe(rotatingCodeAt(SECRET, "a2", T));
    expect(rotatingCodeAt(SECRET, "a1", T)).not.toBe(rotatingCodeAt("other", "a1", T));
  });
  it("counts down to the next rotation", () => {
    expect(ROTATION_SECONDS).toBe(60);
    expect(secondsUntilRotation(T)).toBe(60);
    expect(secondsUntilRotation(T + 59_500)).toBe(1);
  });
});

describe("normalizeCode", () => {
  it("ignores case, spaces and dashes", () => expect(normalizeCode(" ab c-d ")).toBe("ABCD"));
});

describe("codeModeFor", () => {
  it.each([
    ["lab_code", "lab"],
    ["rotating_code", "rotating"],
    ["code_and_network", "rotating"],
    ["anywhere", null],
    ["lab_network", null],
  ] as const)("%s -> %s", (mode, kind) => expect(codeModeFor(mode)).toBe(kind));
});

describe("verifyAccessCode", () => {
  it("accepts the lab code regardless of case and spacing", () => {
    expect(verifyAccessCode("lab_code", "abc 234", { labCode: "ABC234" }, "a1", T)).toBe(true);
    expect(verifyAccessCode("lab_code", "ABC235", { labCode: "ABC234" }, "a1", T)).toBe(false);
    expect(verifyAccessCode("lab_code", "ABC", { labCode: "ABC234" }, "a1", T)).toBe(false);
  });
  it("rejects when no lab code is configured", () => {
    expect(verifyAccessCode("lab_code", "ABC234", {}, "a1", T)).toBe(false);
  });
  it("accepts the current and previous rotating code, not older or future ones", () => {
    const s = { rotatingSecret: SECRET };
    const now = T + 30_000;
    expect(verifyAccessCode("rotating_code", rotatingCodeAt(SECRET, "a1", now), s, "a1", now)).toBe(true);
    expect(verifyAccessCode("rotating_code", rotatingCodeAt(SECRET, "a1", now - MIN), s, "a1", now)).toBe(true);
    const old = rotatingCodeAt(SECRET, "a1", now - 2 * MIN);
    const future = rotatingCodeAt(SECRET, "a1", now + MIN);
    const current = rotatingCodeAt(SECRET, "a1", now);
    const previous = rotatingCodeAt(SECRET, "a1", now - MIN);
    if (old !== current && old !== previous) expect(verifyAccessCode("rotating_code", old, s, "a1", now)).toBe(false);
    if (future !== current && future !== previous) expect(verifyAccessCode("rotating_code", future, s, "a1", now)).toBe(false);
  });
  it("uses the rotating code for code_and_network", () => {
    expect(verifyAccessCode("code_and_network", rotatingCodeAt(SECRET, "a1", T), { rotatingSecret: SECRET }, "a1", T)).toBe(true);
  });
  it("rejects rotating codes when no secret is configured, and any code for code-free modes", () => {
    expect(verifyAccessCode("rotating_code", "123456", {}, "a1", T)).toBe(false);
    expect(verifyAccessCode("anywhere", "123456", { rotatingSecret: SECRET, labCode: "123456" }, "a1", T)).toBe(false);
  });
});

import { LOCKOUT_MS, MAX_FAILURES, nextFailures, unlockAttemptAllowed } from "../../src/logic/accessCode.js";

describe("unlock brute-force protection", () => {
  it("allows attempts below the limit", () => {
    expect(unlockAttemptAllowed(0, null, T)).toBe(true);
    expect(unlockAttemptAllowed(MAX_FAILURES - 1, T, T)).toBe(true);
  });
  it("locks out at the limit until the lockout passes", () => {
    expect(unlockAttemptAllowed(MAX_FAILURES, T, T + LOCKOUT_MS - 1)).toBe(false);
    expect(unlockAttemptAllowed(MAX_FAILURES, T, T + LOCKOUT_MS)).toBe(true);
    expect(unlockAttemptAllowed(MAX_FAILURES, null, T)).toBe(true);
  });
  it("counts failures, resets on success and after an expired lockout", () => {
    expect(nextFailures(3, T, T + 1, true)).toBe(0);
    expect(nextFailures(3, T, T + 1, false)).toBe(4);
    expect(nextFailures(0, null, T, false)).toBe(1);
    expect(nextFailures(MAX_FAILURES, T, T + LOCKOUT_MS, false)).toBe(1);
  });
});
