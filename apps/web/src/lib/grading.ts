import { toCsv } from "@platform/shared";
import type { GradingData, GradingRow } from "./api";

/** Display label for a student: name when allowed (and not blind), else a stable short code. */
export function studentLabel(row: Pick<GradingRow, "uid" | "name">, blind: boolean): string {
  if (!blind && row.name) return row.name;
  return `Student ${row.uid.slice(0, 6)}`;
}

export type GradeState = "ungraded" | "graded" | "regrade" | "auto";

/** Ungraded, graded, auto-graded, or graded on an older version than the latest submission. */
export function gradeState(row: GradingRow, qId: string): GradeState {
  const g = row.grades[qId];
  if (!g) return "ungraded";
  if (g.version !== undefined && g.version < row.version) return "regrade";
  return g.auto ? "auto" : "graded";
}

/** Index of the next row needing a grade on this question, after `from`, wrapping around. */
export function nextUngraded(rows: readonly GradingRow[], qId: string, from: number): number | null {
  for (let step = 1; step <= rows.length; step++) {
    const i = (from + step) % rows.length;
    const s = gradeState(rows[i]!, qId);
    if (s === "ungraded" || s === "regrade") return i;
  }
  return null;
}

export function parseScore(text: string, max: number): number | string {
  if (text.trim() === "") return "Enter a score.";
  const n = Number(text);
  if (!Number.isFinite(n)) return "Enter a number.";
  if (n < 0) return "Score cannot be negative.";
  if (n > max) return `Score cannot exceed ${max}.`;
  return Math.round(n * 100) / 100;
}

/** Gradebook CSV: one row per submission, one column per question, then totals. */
export function gradebookCsv(data: GradingData, blind: boolean): string {
  const qCols = data.questions.map((q, i) => `${i + 1}. ${q.title || q.type} (/${q.points})`);
  const rows = data.rows.map((r) => {
    const out: Record<string, unknown> = {
      student: studentLabel(r, blind),
      email: blind ? "" : (r.email ?? ""),
      section: r.section ?? "",
      version: r.version,
      submitted: new Date(r.submittedAt).toISOString(),
      late: r.late ? "yes" : "no",
    };
    data.questions.forEach((q, i) => (out[qCols[i]!] = r.grades[q.id]?.score ?? ""));
    Object.assign(out, { raw: r.totals.raw, max: r.totals.max, latePenaltyPct: r.totals.latePenaltyPct, final: r.totals.final, complete: r.totals.complete ? "yes" : "no" });
    return out;
  });
  return toCsv(rows, ["student", "email", "section", "version", "submitted", "late", ...qCols, "raw", "max", "latePenaltyPct", "final", "complete"]);
}
