/** Validation for the assignment builder and the student-facing question view. */
import { z } from "zod";
import {
  Assignment,
  Question,
  allowedModels,
  canRun,
  type AccessDecision,
  type DenyReason,
  type Language,
  type MaterialsVisibility,
  type PasteRule,
} from "@platform/shared";

const Id = z.string().min(1).max(60).regex(/^[A-Za-z0-9-]+$/, "letters, digits and dashes only");

export const UpsertAssignmentRequest = z
  .object({
    courseId: Id,
    /** Omit to create. */
    asgId: Id.optional(),
    assignment: Assignment,
  })
  .superRefine((r, ctx) => {
    if (r.assignment.status === "scheduled" && r.assignment.publishAt === undefined) {
      ctx.addIssue({ code: "custom", path: ["assignment", "publishAt"], message: "a scheduled assignment needs a publish time" });
    }
  });
export type UpsertAssignmentRequest = z.infer<typeof UpsertAssignmentRequest>;

export const UpsertQuestionRequest = z
  .object({
    courseId: Id,
    asgId: Id,
    qId: Id.optional(),
    question: Question,
    /** MCQ only. Stored in questionSecrets, never sent to students. */
    correctOption: z.number().int().min(0).max(9).optional(),
  })
  .superRefine((r, ctx) => {
    if (r.question.type === "mcq") {
      const n = r.question.options?.length ?? 0;
      if (r.correctOption === undefined || r.correctOption >= n) {
        ctx.addIssue({ code: "custom", path: ["correctOption"], message: "pick which option is correct" });
      }
    } else if (r.correctOption !== undefined) {
      ctx.addIssue({ code: "custom", path: ["correctOption"], message: "only MCQs have a correct option" });
    }
  });
export type UpsertQuestionRequest = z.infer<typeof UpsertQuestionRequest>;

export const DeleteQuestionRequest = z.object({ courseId: Id, asgId: Id, qId: Id });

/** What a student receives for one question: content only if they may view it, plus what the UI may offer. */
export interface StudentQuestionView {
  id: string;
  type: Question["type"];
  title: string;
  points: number;
  order: number;
  visible: boolean;
  prompt: string | null;
  options: string[] | null;
  language: Language | null;
  starterCode: string | null;
  maxWords: number | null;
  allowedModels: string[];
  canChat: boolean;
  canRun: boolean;
  languages: Language[];
  materialsVisible: MaterialsVisibility;
  externalPaste: PasteRule;
  denyReasons: DenyReason[];
}

export function studentQuestionView(id: string, q: Question, d: AccessDecision): StudentQuestionView {
  const models = allowedModels(d);
  const p = d.permissions;
  return {
    id,
    type: q.type,
    title: q.title,
    points: q.points,
    order: q.order,
    visible: d.canView,
    prompt: d.canView ? q.prompt : null,
    options: d.canView ? (q.options ?? null) : null,
    language: q.language ?? null,
    starterCode: d.canView ? (q.starterCode ?? null) : null,
    maxWords: q.maxWords ?? null,
    allowedModels: models,
    canChat: models.length > 0,
    canRun: canRun(d, q.language ?? p.languages[0]!, 0).allowed,
    languages: p.languages,
    materialsVisible: p.materialsVisible,
    externalPaste: p.editorExternalPaste,
    denyReasons: d.denyReasons,
  };
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}
