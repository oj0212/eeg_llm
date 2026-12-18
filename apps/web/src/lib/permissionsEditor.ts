import { SYSTEM_DEFAULTS, mergePermissions, type PermissionOverrides, type ResolvedPermissions } from "@platform/shared";

export type Field = keyof ResolvedPermissions;

/** Sets a field, or removes it (back to "inherit") when value is undefined. Never mutates. */
export function setOverride<F extends Field>(o: PermissionOverrides, field: F, value: ResolvedPermissions[F] | undefined): PermissionOverrides {
  const next: PermissionOverrides = { ...o };
  if (value === undefined) delete next[field];
  else (next as Record<string, unknown>)[field] = value;
  return next;
}

/** The value this level inherits from the levels above it. */
export function inherited(levelsAbove: PermissionOverrides[]): ResolvedPermissions {
  return mergePermissions(SYSTEM_DEFAULTS, ...levelsAbove);
}

/** Adds or removes an item from a list field, keeping a stable order. */
export function toggleInList<T>(list: readonly T[], item: T, on: boolean, order: readonly T[]): T[] {
  const set = new Set(list);
  if (on) set.add(item);
  else set.delete(item);
  return order.filter((x) => set.has(x));
}

/** Parses a limit input: blank means unlimited (null); otherwise a non-negative integer. */
export function parseLimit(text: string): number | null | "invalid" {
  if (text.trim() === "") return null;
  const n = Number(text);
  return Number.isInteger(n) && n >= 0 ? n : "invalid";
}

export const FIELD_LABELS: Record<Field, string> = {
  llmEnabled: "AI assistance",
  llmModels: "Models offered",
  llmMaxTurns: "AI turns per question",
  llmMaxTokensPerDay: "AI tokens per student per day",
  llmContextQuestion: "AI sees the question",
  llmContextCode: "AI sees the student's code",
  materialsVisible: "Course materials visible",
  materialsDownload: "Materials downloadable",
  editorRun: "Run code",
  editorMaxRuns: "Code runs per question",
  editorExternalPaste: "Pasting from outside",
  languages: "Languages",
  accessMode: "Where it opens",
  singleSession: "One login at a time",
};

export const ACCESS_MODE_LABELS = {
  anywhere: "Anywhere",
  lab_code: "Lab code (fixed)",
  rotating_code: "Rotating lab code",
  lab_network: "Lab network only",
  code_and_network: "Rotating code + lab network",
} as const;
