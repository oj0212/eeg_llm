/**
 * Study mode: a student reads a course material (slides, tutorial sheet, PYQs) with the AI beside
 * it. Its chats go through the same gateway, logging and limits as question chats, filed under a
 * pseudo-assignment id so sessions, exports, experiments and the chat review need no new shape:
 * asgId is STUDY_ASG_ID and qId is the material's id.
 */
import { SYSTEM_DEFAULTS, type Assignment, type Extension, type PermissionOverrides } from "./schema.js";
import { inAudience, mergePermissions } from "./permissions.js";
import { effectiveWindow } from "./window.js";

export const STUDY_ASG_ID = "_study";

export const isStudy = (asgId: string): boolean => asgId === STUDY_ASG_ID;

/** Far future: a study "window" never closes. */
const NEVER = Date.UTC(2100, 0, 1);

/**
 * Permissions for study chats: the course defaults, with no per-material turn limit (a student
 * may study one deck all evening). The daily token cap and allowed models still apply.
 */
export function studyAssignment(): Pick<Assignment, "status" | "window" | "permissions" | "audience"> {
  return { status: "published", window: { availableFrom: 0, dueAt: NEVER }, permissions: { llmMaxTurns: null }, audience: undefined };
}

export interface OpenAssessment {
  id: string;
  title: string;
  status: string;
  window: { availableFrom: number; dueAt: number; hardCloseAt?: number };
  permissions?: PermissionOverrides;
  audience?: Assignment["audience"];
}

/**
 * Study AI is paused while a closed-book assessment (AI turned off) is open for this student,
 * so the study page is not a way around the rules of a quiz. Returns the first such title.
 */
export function studyPausedBy(
  assessments: readonly OpenAssessment[],
  courseDefaults: PermissionOverrides,
  student: { uid: string; section?: string; extensions?: Record<string, Extension> },
  now: number,
): string | null {
  for (const a of assessments) {
    if (a.status !== "published") continue;
    if (!inAudience(a.audience, student)) continue;
    const perms = mergePermissions(SYSTEM_DEFAULTS, courseDefaults, a.permissions);
    if (perms.llmEnabled !== "deny") continue;
    const w = effectiveWindow(a.window as never, student.extensions?.[a.id]);
    if (now >= w.availableFrom && now <= w.hardCloseAt) return a.title;
  }
  return null;
}

/**
 * The text of the page the student has open and the pages beside it, for the model's context.
 * The open page comes first and gets most of the budget; neighbours fill what is left.
 */
export function studyExcerpt(pages: readonly string[], page: number, budgetChars = 6000): { text: string; pages: number[] } {
  if (pages.length === 0) return { text: "", pages: [] };
  const current = Math.min(Math.max(1, Math.round(page)), pages.length);
  const cut = (raw: string, max: number) => (raw.length > max ? `${raw.slice(0, max - 1)}…` : raw);
  const chosen: { p: number; text: string }[] = [];
  const own = pages[current - 1]!.trim();
  if (own) chosen.push({ p: current, text: cut(own, Math.floor(budgetChars * 0.6)) });
  let left = budgetChars - (chosen[0]?.text.length ?? 0);
  for (const p of [current + 1, current - 1, current + 2]) {
    const raw = (pages[p - 1] ?? "").trim();
    if (p < 1 || p > pages.length || !raw || left < 200) continue;
    const text = cut(raw, left);
    chosen.push({ p, text });
    left -= text.length;
  }
  chosen.sort((a, b) => a.p - b.p);
  return {
    text: chosen.map((c) => `[Page ${c.p}${c.p === current ? ", open on screen" : ""}]\n${c.text}`).join("\n\n"),
    pages: chosen.map((c) => c.p),
  };
}
