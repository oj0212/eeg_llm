/**
 * Roster import. Admins paste or upload rows (from the ERP export); every
 * row is validated and the whole import is rejected if any row is bad, so a
 * half-imported roster never happens.
 */
import { z } from "zod";
import { Role } from "@platform/shared";

export const RosterRow = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.string().email()),
  name: z.string().trim().min(1).max(120),
  bitsId: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((v) => (v === "" ? undefined : v)),
  section: z
    .string()
    .trim()
    .max(20)
    .optional()
    .transform((v) => (v === "" ? undefined : v)),
  role: Role.default("student"),
});
export type RosterRow = z.infer<typeof RosterRow>;

export const ImportRosterRequest = z.object({
  courseId: z.string().min(1).max(60),
  rows: z.array(z.unknown()).min(1).max(2000),
  /** When true, roster entries for this course that are not in `rows` are deactivated. */
  replace: z.boolean().default(false),
});

export interface RowError {
  row: number;
  message: string;
}

export type ParseResult = { ok: true; rows: RosterRow[] } | { ok: false; errors: RowError[] };

export function parseRosterRows(raw: unknown[]): ParseResult {
  const rows: RosterRow[] = [];
  const errors: RowError[] = [];
  const seen = new Map<string, number>();
  raw.forEach((item, index) => {
    const rowNumber = index + 1;
    const parsed = RosterRow.safeParse(item);
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      errors.push({ row: rowNumber, message: `${issue.path.join(".") || "row"}: ${issue.message}` });
      return;
    }
    const firstSeen = seen.get(parsed.data.email);
    if (firstSeen !== undefined) {
      errors.push({ row: rowNumber, message: `duplicate email (first on row ${firstSeen})` });
      return;
    }
    seen.set(parsed.data.email, rowNumber);
    rows.push(parsed.data);
  });
  return errors.length > 0 ? { ok: false, errors } : { ok: true, rows };
}

export interface StoredRosterEntry {
  email: string;
  name: string;
  bitsId?: string;
  role: z.infer<typeof Role>;
  courseIds: string[];
  sections: Record<string, string>;
  active: boolean;
  powers?: Record<string, boolean>;
}

/**
 * Merges one imported row into the person's roster entry. A person can be on
 * several courses; importing never downgrades an existing admin or TA to a
 * student (that must be done explicitly through setStaff).
 */
export function mergeRosterEntry(
  existing: StoredRosterEntry | undefined,
  row: RosterRow,
  courseId: string,
): StoredRosterEntry {
  const courseIds = existing ? [...new Set([...existing.courseIds, courseId])] : [courseId];
  const sections = { ...(existing?.sections ?? {}) };
  if (row.section !== undefined) sections[courseId] = row.section;
  else delete sections[courseId];
  const keepStaffRole = existing !== undefined && existing.role !== "student" && row.role === "student";
  const entry: StoredRosterEntry = {
    email: row.email,
    name: row.name,
    role: keepStaffRole ? existing.role : row.role,
    courseIds,
    sections,
    active: true,
  };
  const bitsId = row.bitsId ?? existing?.bitsId;
  if (bitsId !== undefined) entry.bitsId = bitsId;
  if (existing?.powers !== undefined) entry.powers = existing.powers;
  return entry;
}

/** Emails on this course that a replace-import should drop from the course. */
export function emailsToRemove(currentEmails: readonly string[], rows: readonly RosterRow[]): string[] {
  const keep = new Set(rows.map((r) => r.email));
  return currentEmails.filter((e) => !keep.has(e));
}
