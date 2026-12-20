/** Research exports: CSV/JSONL writers and stable pseudonyms. */
import { createHmac } from "node:crypto";
import { z } from "zod";

export const EXPORT_KINDS = ["chats", "submissions", "grades", "editorEvents", "materialViews", "identityMap"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

export const ExportRequest = z
  .object({
    courseId: z.string().min(1).max(60),
    asgId: z.string().min(1).max(60).optional(),
    kinds: z.array(z.enum(EXPORT_KINDS)).min(1),
    pseudonymize: z.boolean().default(true),
    format: z.enum(["csv", "jsonl"]).default("csv"),
  })
  .superRefine((r, ctx) => {
    if (r.pseudonymize && r.kinds.includes("identityMap")) {
      ctx.addIssue({ code: "custom", path: ["kinds"], message: "the identity map is only exported without pseudonyms" });
    }
  });
export type ExportRequest = z.infer<typeof ExportRequest>;

/** Same uid and salt always give the same code; without the salt the code cannot be reversed. */
export function pseudonym(uid: string, salt: string): string {
  return "P" + createHmac("sha256", salt).update(uid).digest("hex").slice(0, 10);
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  // Guard against spreadsheet formula injection from student-written text.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: readonly Record<string, unknown>[], columns: readonly string[]): string {
  const lines = [columns.join(",")];
  for (const row of rows) lines.push(columns.map((c) => csvCell(row[c])).join(","));
  return lines.join("\n") + "\n";
}

export function toJsonl(rows: readonly Record<string, unknown>[]): string {
  return rows.map((r) => JSON.stringify(r)).join("\n") + (rows.length ? "\n" : "");
}

/** Replaces identity fields with the pseudonym; drops names, emails and IPs. */
export function scrub(row: Record<string, unknown>, salt: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === "uid" && typeof v === "string") out.participant = pseudonym(v, salt);
    else if (["name", "email", "bitsId", "ip", "lastAttemptIp"].includes(k)) continue;
    else out[k] = v;
  }
  return out;
}

export const EXPORT_COLUMNS: Record<Exclude<ExportKind, "identityMap">, string[]> = {
  chats: ["sessionId", "turnId", "participant", "uid", "courseId", "asgId", "qId", "role", "modelChosen", "providerModelId", "text", "tokensIn", "tokensOut", "latencyMs", "streamStatus", "blockReasons", "systemPromptHash", "armId", "ts"],
  submissions: ["participant", "uid", "courseId", "asgId", "version", "submittedAt", "late", "latePenaltyPct", "auto", "answers"],
  grades: ["participant", "uid", "courseId", "asgId", "qId", "score", "max", "auto", "feedback", "gradedAt", "released"],
  editorEvents: ["participant", "uid", "courseId", "asgId", "qId", "type", "seq", "serverTs", "clientTs", "language", "code", "ok", "timedOut", "durationMs", "stderr", "text", "source", "blocked", "aiMatch", "state"],
  materialViews: ["participant", "uid", "courseId", "materialId", "ts"],
};
