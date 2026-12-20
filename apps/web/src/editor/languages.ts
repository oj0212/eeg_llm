import type { Language } from "@platform/shared";

export const MONACO_LANGUAGE: Record<Language, string> = { python: "python", javascript: "javascript", c: "c", cpp: "cpp", java: "java" };
export const LANGUAGE_LABELS: Record<Language, string> = { python: "Python", javascript: "JavaScript", c: "C", cpp: "C++", java: "Java" };
/** Languages the browser can run today. Others are editable and submittable but not runnable yet. */
export const RUNNABLE: ReadonlySet<Language> = new Set<Language>(["python"]);
