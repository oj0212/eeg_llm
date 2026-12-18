/** Course settings validation: titles, default permissions and lab network ranges. */
import { z } from "zod";
import { PermissionOverrides, isValidCidr } from "@platform/shared";

export const UpsertCourseRequest = z.object({
  courseId: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/, "use lowercase letters, digits and dashes"),
  title: z.string().trim().min(1).max(200),
  term: z.string().trim().min(1).max(50),
  defaults: PermissionOverrides.default({}),
  labNetworks: z
    .array(z.string().trim())
    .max(50)
    .default([])
    .refine((list) => list.every(isValidCidr), { message: "every lab network must be a valid IP or CIDR range" }),
});
export type UpsertCourseRequest = z.infer<typeof UpsertCourseRequest>;
