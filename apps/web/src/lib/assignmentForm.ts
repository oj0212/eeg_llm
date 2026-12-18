import { Assignment, type PermissionOverrides } from "@platform/shared";
import { fromLocalInput, toLocalInput } from "./materials";

export interface AssignmentForm {
  title: string;
  status: "draft" | "scheduled" | "published" | "archived";
  publishAt: string;
  availableFrom: string;
  dueAt: string;
  hardCloseAt: string;
  penaltyPctPerDay: string;
  maxPenaltyPct: string;
  maxSubmissions: string;
  sections: string;
  permissions: PermissionOverrides;
}

export function emptyForm(now = Date.now()): AssignmentForm {
  const hour = 3600_000;
  // Next whole hour in local time (IST is UTC+5:30, so rounding raw milliseconds would land on :30).
  const d = new Date(now);
  if (d.getMinutes() !== 0 || d.getSeconds() !== 0 || d.getMilliseconds() !== 0) d.setHours(d.getHours() + 1);
  d.setMinutes(0, 0, 0);
  const start = d.getTime();
  return {
    title: "",
    status: "draft",
    publishAt: "",
    availableFrom: toLocalInput(start),
    dueAt: toLocalInput(start + 7 * 24 * hour),
    hardCloseAt: "",
    penaltyPctPerDay: "",
    maxPenaltyPct: "100",
    maxSubmissions: "",
    sections: "",
    permissions: {},
  };
}

export function formFromAssignment(a: Assignment): AssignmentForm {
  return {
    title: a.title,
    status: a.status,
    publishAt: a.publishAt !== undefined ? toLocalInput(a.publishAt) : "",
    availableFrom: toLocalInput(a.window.availableFrom),
    dueAt: toLocalInput(a.window.dueAt),
    hardCloseAt: a.window.hardCloseAt !== undefined ? toLocalInput(a.window.hardCloseAt) : "",
    penaltyPctPerDay: a.latePolicy ? String(a.latePolicy.penaltyPctPerDay) : "",
    maxPenaltyPct: a.latePolicy ? String(a.latePolicy.maxPenaltyPct) : "100",
    maxSubmissions: a.maxSubmissions === null ? "" : String(a.maxSubmissions),
    sections: (a.audience?.sections ?? []).join(", "),
    permissions: a.permissions,
  };
}

export type FormResult = { ok: true; assignment: Assignment } | { ok: false; error: string };

export function assignmentFromForm(f: AssignmentForm): FormResult {
  const availableFrom = fromLocalInput(f.availableFrom);
  const dueAt = fromLocalInput(f.dueAt);
  if (availableFrom === null) return { ok: false, error: "Set when the assignment opens." };
  if (dueAt === null) return { ok: false, error: "Set the due time." };
  const hardCloseAt = f.hardCloseAt.trim() === "" ? undefined : fromLocalInput(f.hardCloseAt);
  if (hardCloseAt === null) return { ok: false, error: "The hard close time is not valid." };
  const publishAt = f.status === "scheduled" ? fromLocalInput(f.publishAt) : undefined;
  if (publishAt === null) return { ok: false, error: "Set when the assignment should be published." };

  let latePolicy: Assignment["latePolicy"];
  if (f.penaltyPctPerDay.trim() !== "") {
    const per = Number(f.penaltyPctPerDay);
    const max = Number(f.maxPenaltyPct || "100");
    if (!(per >= 0 && per <= 100) || !(max >= 0 && max <= 100)) return { ok: false, error: "Late penalties must be between 0 and 100%." };
    latePolicy = { penaltyPctPerDay: per, maxPenaltyPct: max };
  }
  let maxSubmissions: number | null = null;
  if (f.maxSubmissions.trim() !== "") {
    const n = Number(f.maxSubmissions);
    if (!Number.isInteger(n) || n < 1) return { ok: false, error: "Maximum submissions must be a whole number of at least 1, or blank." };
    maxSubmissions = n;
  }
  const sections = f.sections.split(/[\s,]+/).filter(Boolean);

  const parsed = Assignment.safeParse({
    title: f.title.trim(),
    status: f.status,
    ...(publishAt !== undefined ? { publishAt } : {}),
    window: { availableFrom, dueAt, ...(hardCloseAt !== undefined ? { hardCloseAt } : {}) },
    ...(latePolicy ? { latePolicy } : {}),
    permissions: f.permissions,
    ...(sections.length > 0 ? { audience: { sections } } : {}),
    maxSubmissions,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    const where = issue.path.join(".");
    if (where === "title") return { ok: false, error: "Give the assignment a title." };
    if (where === "window.dueAt") return { ok: false, error: "The due time must be after the opening time." };
    if (where === "window.hardCloseAt") return { ok: false, error: "The hard close must be on or after the due time." };
    return { ok: false, error: `${where}: ${issue.message}` };
  }
  return { ok: true, assignment: parsed.data };
}
