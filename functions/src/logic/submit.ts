/**
 * Submission and auto-submission. The server clock decides lateness; the
 * draft at the moment of submission becomes an immutable version.
 */
import {
  canSubmit,
  effectiveWindow,
  latePenaltyPct,
  type AccessDecision,
  type Answer,
  type DenyReason,
  type Extension,
  type LatePolicy,
  type SubmissionVersion,
  type TimeWindow,
} from "@platform/shared";

/** Keeps only answers to questions that exist, so stale draft keys never reach grading. */
export function cleanAnswers(answers: Record<string, Answer> | undefined, questionIds: readonly string[]): Record<string, Answer> {
  const out: Record<string, Answer> = {};
  for (const id of questionIds) {
    const a = answers?.[id];
    if (a !== undefined) out[id] = a;
  }
  return out;
}

export function hasAnyAnswer(answers: Record<string, Answer>): boolean {
  return Object.values(answers).some(
    (a) => (a.text ?? "").trim() !== "" || (a.code ?? "").trim() !== "" || a.choice !== undefined,
  );
}

export type SubmissionPlan = { ok: true; version: SubmissionVersion } | { ok: false; reasons: DenyReason[] };

export function planSubmission(input: {
  decision: AccessDecision;
  answers: Record<string, Answer> | undefined;
  questionIds: readonly string[];
  existingVersions: number;
  maxSubmissions: number | null;
  now: number;
}): SubmissionPlan {
  const verdict = canSubmit(input.decision, input.existingVersions, input.maxSubmissions);
  if (!verdict.allowed) return { ok: false, reasons: verdict.reasons };
  return {
    ok: true,
    version: {
      version: input.existingVersions + 1,
      answers: cleanAnswers(input.answers, input.questionIds),
      submittedAt: input.now,
      late: input.decision.phase === "late",
      latePenaltyPct: input.decision.latePenaltyPctNow,
      auto: false,
    },
  };
}

export interface AutoSubmitCandidate {
  uid: string;
  extension?: Extension;
  answers: Record<string, Answer> | undefined;
  alreadySubmitted: boolean;
}

/**
 * Students whose own hard close has passed, who never submitted, and who
 * have a non-empty draft. Their draft is submitted as of their hard close.
 */
export function planAutoSubmissions(input: {
  window: TimeWindow;
  latePolicy: LatePolicy | undefined;
  questionIds: readonly string[];
  candidates: readonly AutoSubmitCandidate[];
  now: number;
}): { uid: string; version: SubmissionVersion }[] {
  const out: { uid: string; version: SubmissionVersion }[] = [];
  for (const c of input.candidates) {
    if (c.alreadySubmitted) continue;
    const w = effectiveWindow(input.window, c.extension);
    if (input.now <= w.hardCloseAt) continue;
    const answers = cleanAnswers(c.answers, input.questionIds);
    if (!hasAnyAnswer(answers)) continue;
    const at = w.hardCloseAt;
    out.push({
      uid: c.uid,
      version: {
        version: 1,
        answers,
        submittedAt: at,
        late: at > w.dueAt,
        latePenaltyPct: latePenaltyPct(w, at, input.latePolicy),
        auto: true,
      },
    });
  }
  return out;
}
