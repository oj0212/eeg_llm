/**
 * Grading: MCQ auto-scores, manual scores with feedback, totals with late
 * penalty. Grades live in their own collection that students can read only
 * after release, so auto-scores never leak the MCQ answer key early.
 */
import { z } from "zod";
import type { Answer } from "@platform/shared";

export interface QuestionScoreInfo {
  id: string;
  type: "code" | "paragraph" | "mcq";
  points: number;
}

export interface QuestionGrade {
  score: number;
  max: number;
  feedback: string;
  auto: boolean;
  gradedBy: string | null;
  gradedAt: number;
}

/** Full marks for the correct option, zero otherwise (including unanswered). */
export function autoGradeMcq(
  answers: Record<string, Answer>,
  questions: readonly QuestionScoreInfo[],
  keys: Record<string, number | undefined>,
  now: number,
): Record<string, QuestionGrade> {
  const out: Record<string, QuestionGrade> = {};
  for (const q of questions) {
    if (q.type !== "mcq") continue;
    const key = keys[q.id];
    if (key === undefined) continue;
    const correct = answers[q.id]?.choice === key;
    out[q.id] = { score: correct ? q.points : 0, max: q.points, feedback: "", auto: true, gradedBy: null, gradedAt: now };
  }
  return out;
}

export const GradeRequest = z.object({
  courseId: z.string().min(1).max(60),
  asgId: z.string().min(1).max(60),
  uid: z.string().min(1).max(128),
  qId: z.string().min(1).max(60),
  score: z.number().min(0),
  feedback: z.string().max(5000).default(""),
});
export type GradeRequest = z.infer<typeof GradeRequest>;

export function validateScore(score: number, max: number): string | null {
  if (!Number.isFinite(score) || score < 0) return "Score cannot be negative.";
  if (score > max) return `Score cannot exceed ${max}.`;
  return null;
}

export interface Totals {
  raw: number;
  max: number;
  gradedQuestions: number;
  totalQuestions: number;
  latePenaltyPct: number;
  final: number;
  complete: boolean;
}

/** Final = raw minus the late penalty percentage of raw, rounded to 2 decimals. */
export function computeTotals(grades: Record<string, QuestionGrade>, questions: readonly QuestionScoreInfo[], latePenaltyPct: number): Totals {
  let raw = 0;
  let graded = 0;
  for (const q of questions) {
    const g = grades[q.id];
    if (g) {
      raw += g.score;
      graded += 1;
    }
  }
  const max = questions.reduce((s, q) => s + q.points, 0);
  // raw * (100 - pct) is exact for scores with up to 2 decimals; rounding it gives correct half-up cents.
  const final = Math.round(raw * (100 - latePenaltyPct)) / 100;
  return { raw, max, gradedQuestions: graded, totalQuestions: questions.length, latePenaltyPct, final, complete: graded === questions.length };
}
