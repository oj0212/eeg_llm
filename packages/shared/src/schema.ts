/**
 * Shared data model. Every Firestore document and every Cloud Function input
 * is validated against these schemas, so the client, the functions and the
 * analysis pipeline agree on one definition.
 */
import { z } from "zod";

export const MODEL_KEYS = ["claude", "gpt", "gemini"] as const;
export const ModelKey = z.enum(MODEL_KEYS);
export type ModelKey = z.infer<typeof ModelKey>;

export const LANGUAGES = ["python", "javascript", "c", "cpp", "java"] as const;
export const Language = z.enum(LANGUAGES);
export type Language = z.infer<typeof Language>;

export const ROLES = ["student", "ta", "admin", "researcher"] as const;
export const Role = z.enum(ROLES);
export type Role = z.infer<typeof Role>;

export const AllowDeny = z.enum(["allow", "deny"]);
export type AllowDeny = z.infer<typeof AllowDeny>;

export const PasteRule = z.enum(["allow", "deny", "log"]);
export type PasteRule = z.infer<typeof PasteRule>;

export const ACCESS_MODES = [
  "anywhere",
  "lab_code",
  "rotating_code",
  "lab_network",
  "code_and_network",
] as const;
export const AccessMode = z.enum(ACCESS_MODES);
export type AccessMode = z.infer<typeof AccessMode>;

export const MaterialsVisibility = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("all") }),
  z.object({ mode: z.literal("none") }),
  z.object({ mode: z.literal("list"), ids: z.array(z.string().min(1)).max(500) }),
]);
export type MaterialsVisibility = z.infer<typeof MaterialsVisibility>;

/** null means "no limit". */
const Limit = z.number().int().nonnegative().nullable();

/**
 * A fully resolved permission set. Course defaults are merged over
 * SYSTEM_DEFAULTS to produce one of these, then assignment and question
 * overrides are applied on top.
 */
export const ResolvedPermissions = z.object({
  llmEnabled: AllowDeny,
  llmModels: z.array(ModelKey),
  llmMaxTurns: Limit,
  llmMaxTokensPerDay: Limit,
  llmContextQuestion: AllowDeny,
  llmContextCode: AllowDeny,
  materialsVisible: MaterialsVisibility,
  materialsDownload: AllowDeny,
  editorRun: AllowDeny,
  editorMaxRuns: Limit,
  editorExternalPaste: PasteRule,
  languages: z.array(Language).min(1),
  accessMode: AccessMode,
  singleSession: AllowDeny,
});
export type ResolvedPermissions = z.infer<typeof ResolvedPermissions>;

/**
 * Overrides at one level. A field that is absent means "inherit from the
 * level above"; the admin UI deletes a field to set it back to inherit.
 */
export const PermissionOverrides = ResolvedPermissions.partial().strict();
export type PermissionOverrides = z.infer<typeof PermissionOverrides>;

export const PERMISSION_FIELDS = Object.keys(
  ResolvedPermissions.shape,
) as (keyof ResolvedPermissions)[];

/** Platform-wide fallback, used where a course sets nothing. Conservative on access, open on learning tools. */
export const SYSTEM_DEFAULTS: ResolvedPermissions = {
  llmEnabled: "allow",
  llmModels: ["claude", "gpt", "gemini"],
  llmMaxTurns: 40,
  llmMaxTokensPerDay: 200_000,
  llmContextQuestion: "allow",
  llmContextCode: "deny",
  materialsVisible: { mode: "all" },
  materialsDownload: "deny",
  editorRun: "allow",
  editorMaxRuns: 200,
  editorExternalPaste: "log",
  languages: ["python"],
  accessMode: "anywhere",
  singleSession: "deny",
};

/** Epoch milliseconds. */
const Millis = z.number().int().nonnegative();

export const TimeWindow = z
  .object({
    availableFrom: Millis,
    dueAt: Millis,
    /** Defaults to dueAt (no late period) when absent. */
    hardCloseAt: Millis.optional(),
  })
  .refine((w) => w.dueAt >= w.availableFrom, {
    message: "dueAt must be on or after availableFrom",
    path: ["dueAt"],
  })
  .refine((w) => w.hardCloseAt === undefined || w.hardCloseAt >= w.dueAt, {
    message: "hardCloseAt must be on or after dueAt",
    path: ["hardCloseAt"],
  });
export type TimeWindow = z.infer<typeof TimeWindow>;

export const LatePolicy = z.object({
  /** Percent of the score removed per started day late. */
  penaltyPctPerDay: z.number().min(0).max(100),
  /** Upper bound on the total penalty. */
  maxPenaltyPct: z.number().min(0).max(100).default(100),
});
export type LatePolicy = z.infer<typeof LatePolicy>;

export const Extension = z
  .object({
    dueAt: Millis,
    hardCloseAt: Millis.optional(),
    reason: z.string().max(500).optional(),
    grantedBy: z.string().min(1),
  })
  .refine((e) => e.hardCloseAt === undefined || e.hardCloseAt >= e.dueAt, {
    message: "hardCloseAt must be on or after dueAt",
    path: ["hardCloseAt"],
  });
export type Extension = z.infer<typeof Extension>;

export const ContentStatus = z.enum(["draft", "scheduled", "published", "archived"]);
export type ContentStatus = z.infer<typeof ContentStatus>;

export const Audience = z.object({
  sections: z.array(z.string().min(1)).optional(),
  uids: z.array(z.string().min(1)).optional(),
});
export type Audience = z.infer<typeof Audience>;

export const Assignment = z.object({
  title: z.string().min(1).max(200),
  status: ContentStatus,
  publishAt: Millis.optional(),
  window: TimeWindow,
  latePolicy: LatePolicy.optional(),
  permissions: PermissionOverrides.default({}),
  audience: Audience.optional(),
  experimentId: z.string().optional(),
  maxSubmissions: z.number().int().positive().nullable().default(null),
});
export type Assignment = z.infer<typeof Assignment>;

export const QuestionType = z.enum(["code", "paragraph", "mcq"]);
export const Question = z.object({
  type: QuestionType,
  prompt: z.string().min(1).max(50_000),
  points: z.number().nonnegative(),
  order: z.number().int().nonnegative(),
  permissions: PermissionOverrides.default({}),
});
export type Question = z.infer<typeof Question>;

export const MaterialKind = z.enum(["slides", "tut", "lab", "other"]);
export type MaterialKind = z.infer<typeof MaterialKind>;

export const Material = z.object({
  kind: MaterialKind,
  title: z.string().min(1).max(200),
  storagePath: z.string().min(1),
  status: ContentStatus,
  publishAt: Millis.optional(),
  order: z.number().int().nonnegative().default(0),
  week: z.number().int().positive().optional(),
  audience: Audience.optional(),
});
export type Material = z.infer<typeof Material>;

export const Course = z.object({
  title: z.string().min(1).max(200),
  term: z.string().min(1).max(50),
  defaults: PermissionOverrides.default({}),
  /** CIDR ranges that count as "lab network", e.g. "10.20.0.0/16". */
  labNetworks: z.array(z.string()).default([]),
});
export type Course = z.infer<typeof Course>;
