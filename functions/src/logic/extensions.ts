/** Per-student deadline extensions. */
import { z } from "zod";

export const SetExtensionRequest = z
  .object({
    courseId: z.string().min(1).max(60),
    asgId: z.string().min(1).max(60),
    uid: z.string().min(1).max(128),
    /** Null removes the extension. */
    extension: z
      .object({
        dueAt: z.number().int().nonnegative(),
        hardCloseAt: z.number().int().nonnegative().optional(),
        reason: z.string().trim().max(500).optional(),
      })
      .nullable(),
  })
  .superRefine((r, ctx) => {
    const e = r.extension;
    if (e && e.hardCloseAt !== undefined && e.hardCloseAt < e.dueAt) {
      ctx.addIssue({ code: "custom", path: ["extension", "hardCloseAt"], message: "hard close must be on or after the new due time" });
    }
  });
export type SetExtensionRequest = z.infer<typeof SetExtensionRequest>;

/** An extension may only move the deadline later than the assignment's own due time. */
export function checkExtension(newDueAt: number, assignmentDueAt: number): string | null {
  return newDueAt <= assignmentDueAt ? "An extension must be later than the assignment's due time." : null;
}
