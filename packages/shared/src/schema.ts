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
  // A student using the platform as their main study tool needs about 5 lakh tokens on a busy
  // day before exams (docs/COSTS.md); budget alerts, not this cap, guard the total bill.
  llmMaxTokensPerDay: 600_000,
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
export type QuestionType = z.infer<typeof QuestionType>;

export const Question = z
  .object({
    type: QuestionType,
    title: z.string().trim().max(200).default(""),
    /** Markdown shown to the student. */
    prompt: z.string().min(1).max(50_000),
    points: z.number().nonnegative().max(1000),
    order: z.number().int().nonnegative(),
    permissions: PermissionOverrides.default({}),
    /** MCQ only: the choices shown. The correct index lives in questionSecrets. */
    options: z.array(z.string().trim().min(1).max(1000)).max(10).optional(),
    /** Code only: the language the starter code is written in. */
    language: Language.optional(),
    starterCode: z.string().max(20_000).optional(),
    /** Paragraph only. */
    maxWords: z.number().int().positive().max(10_000).optional(),
  })
  .superRefine((q, ctx) => {
    if (q.type === "mcq" && (q.options?.length ?? 0) < 2) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "an MCQ needs at least two options" });
    }
    if (q.type !== "mcq" && q.options !== undefined) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "only MCQs have options" });
    }
  });
export type Question = z.infer<typeof Question>;

/** One student's answer to one question. Which fields apply depends on the question type. */
export const Answer = z
  .object({
    text: z.string().max(100_000).optional(),
    code: z.string().max(200_000).optional(),
    language: Language.optional(),
    choice: z.number().int().min(0).max(9).optional(),
  })
  .strict();
export type Answer = z.infer<typeof Answer>;

export const Draft = z.object({
  uid: z.string().min(1),
  courseId: z.string().min(1),
  asgId: z.string().min(1),
  answers: z.record(z.string(), Answer).default({}),
  updatedAt: z.number().int().nonnegative(),
  locked: z.boolean().optional(),
});
export type Draft = z.infer<typeof Draft>;

export interface SubmissionVersion {
  version: number;
  answers: Record<string, Answer>;
  submittedAt: number;
  late: boolean;
  latePenaltyPct: number;
  auto: boolean;
}

export const CHAT_ROLES = ["user", "assistant", "blocked"] as const;
export type ChatRole = (typeof CHAT_ROLES)[number];
export type StreamStatus = "complete" | "interrupted" | "provider_error" | "not_started";

/**
 * Fields of a turn that could reveal a student's experiment arm (the hidden prompt's
 * fingerprint and length) or are for staff only. Stored in chatSessionsPrivate, which
 * students and graders cannot read; the student-readable turn omits them.
 */
export const PRIVATE_TURN_FIELDS = ["systemPromptHash", "tokensIn", "providerError"] as const;

export interface ChatTurn {
  role: ChatRole;
  text: string;
  uid: string;
  courseId: string;
  asgId: string;
  qId: string;
  sessionId: string;
  modelChosen: ModelKey;
  providerModelId: string | null;
  systemPromptHash: string | null;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number | null;
  permissionSnapshot: ResolvedPermissions | null;
  blockReasons: string[];
  streamStatus: StreamStatus | null;
  /** In study mode, the page of the material the student had open. */
  studyPage?: number | null;
  /** Why the provider failed, for staff. Stored privately with the prompt hash and input tokens. */
  providerError?: string | null;
  /** Server time the turn was written. */
  ts: number;
  /** For assistant turns, the id of the user turn it answers. */
  replyTo: string | null;
}

/** Bump this when the consent text changes; everyone is asked again. */
export const CONSENT_VERSION = "2027-01";

export const MaterialKind = z.enum(["slides", "tut", "lab", "pyq", "other"]);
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
