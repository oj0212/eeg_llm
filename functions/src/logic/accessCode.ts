/**
 * Lab access codes.
 * - lab_code: a fixed 6-character code the instructor announces in the lab.
 * - rotating_code (and code_and_network): a 6-digit code derived from a secret
 *   and the clock, shown on the lab projector and changing every 60 seconds.
 *   The previous code stays valid for one extra step to absorb typing time.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { AccessMode } from "@platform/shared";

export const ROTATION_SECONDS = 60;
// No 0/O or 1/I/L, so codes read aloud or off a projector are not misheard.
const LAB_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newRotatingSecret(): string {
  return randomBytes(32).toString("base64url");
}

export function newLabCode(length = 6): string {
  const bytes = randomBytes(length);
  let code = "";
  for (const b of bytes) code += LAB_ALPHABET[b % LAB_ALPHABET.length];
  return code;
}

function counterAt(ms: number): number {
  return Math.floor(ms / 1000 / ROTATION_SECONDS);
}

function codeForCounter(secret: string, asgId: string, counter: number): string {
  const digest = createHmac("sha256", secret).update(`${asgId}:${counter}`).digest();
  return String(digest.readUInt32BE(0) % 1_000_000).padStart(6, "0");
}

export function rotatingCodeAt(secret: string, asgId: string, ms: number): string {
  return codeForCounter(secret, asgId, counterAt(ms));
}

export function secondsUntilRotation(ms: number): number {
  const stepMs = ROTATION_SECONDS * 1000;
  return Math.ceil((stepMs - (ms % stepMs)) / 1000);
}

export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]+/g, "");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function codeModeFor(mode: AccessMode): "lab" | "rotating" | null {
  if (mode === "lab_code") return "lab";
  if (mode === "rotating_code" || mode === "code_and_network") return "rotating";
  return null;
}

export interface CodeSecrets {
  labCode?: string;
  rotatingSecret?: string;
}

export function verifyAccessCode(
  mode: AccessMode,
  input: string,
  secrets: CodeSecrets,
  asgId: string,
  now: number,
): boolean {
  const kind = codeModeFor(mode);
  const code = normalizeCode(input);
  if (kind === "lab") return secrets.labCode !== undefined && safeEqual(code, normalizeCode(secrets.labCode));
  if (kind === "rotating" && secrets.rotatingSecret !== undefined) {
    const c = counterAt(now);
    return [c, c - 1].some((k) => safeEqual(code, codeForCounter(secrets.rotatingSecret!, asgId, k)));
  }
  return false;
}

/** Brute-force protection: after MAX_FAILURES wrong codes, wait LOCKOUT_MS. */
export const MAX_FAILURES = 8;
export const LOCKOUT_MS = 5 * 60 * 1000;

export function unlockAttemptAllowed(failures: number, lastFailureAt: number | null, now: number): boolean {
  if (failures < MAX_FAILURES || lastFailureAt === null) return true;
  return now - lastFailureAt >= LOCKOUT_MS;
}

/** Failure counter after an attempt; resets once a lockout has passed. */
export function nextFailures(failures: number, lastFailureAt: number | null, now: number, success: boolean): number {
  if (success) return 0;
  const expired = lastFailureAt !== null && now - lastFailureAt >= LOCKOUT_MS;
  return (expired ? 0 : failures) + 1;
}
