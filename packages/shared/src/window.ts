/**
 * Time windows, extensions and late penalties. All times are epoch
 * milliseconds from the server clock; the client clock is never trusted.
 */
import type { Extension, LatePolicy, TimeWindow } from "./schema.js";

export type Phase = "not_open" | "open" | "late" | "closed";

export interface EffectiveWindow {
  availableFrom: number;
  dueAt: number;
  hardCloseAt: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Applies a per-student extension. An extension moves the due time; if it
 * does not give its own hard close, the original late period length is kept.
 */
export function effectiveWindow(base: TimeWindow, extension?: Extension): EffectiveWindow {
  const baseHard = base.hardCloseAt ?? base.dueAt;
  if (!extension) {
    return { availableFrom: base.availableFrom, dueAt: base.dueAt, hardCloseAt: baseHard };
  }
  const latePeriod = baseHard - base.dueAt;
  const hardCloseAt = extension.hardCloseAt ?? extension.dueAt + latePeriod;
  return { availableFrom: base.availableFrom, dueAt: extension.dueAt, hardCloseAt };
}

/**
 * Boundaries are inclusive: a submission at exactly dueAt is on time, and
 * one at exactly hardCloseAt is still accepted as late.
 */
export function phaseAt(window: EffectiveWindow, now: number): Phase {
  if (now < window.availableFrom) return "not_open";
  if (now <= window.dueAt) return "open";
  if (now <= window.hardCloseAt) return "late";
  return "closed";
}

/** Percent penalty for a submission at `submittedAt`. Every started day counts as a full day. */
export function latePenaltyPct(
  window: EffectiveWindow,
  submittedAt: number,
  policy: LatePolicy | undefined,
): number {
  if (!policy || submittedAt <= window.dueAt) return 0;
  const daysLate = Math.ceil((submittedAt - window.dueAt) / DAY_MS);
  return Math.min(daysLate * policy.penaltyPctPerDay, policy.maxPenaltyPct);
}
