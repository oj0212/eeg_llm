/**
 * The permission engine. One pure function, resolveAccess(), decides what a
 * student may do on a question at a moment in time. Every gated Cloud
 * Function calls it; the client only uses its result to show or hide UI.
 *
 * Resolution order (most specific explicit value wins):
 *   SYSTEM_DEFAULTS -> course defaults -> assignment overrides -> question overrides
 * A per-student extension changes only the time window.
 */
import {
  PERMISSION_FIELDS,
  SYSTEM_DEFAULTS,
  type Assignment,
  type Audience,
  type Extension,
  type ModelKey,
  type PermissionOverrides,
  type ResolvedPermissions,
} from "./schema.js";
import { ipInAnyCidr } from "./network.js";
import { effectiveWindow, latePenaltyPct, phaseAt, type EffectiveWindow, type Phase } from "./window.js";

export type DenyReason =
  | "assignment_not_published"
  | "not_in_audience"
  | "not_open_yet"
  | "closed"
  | "access_code_required"
  | "network_not_allowed"
  | "llm_disabled"
  | "model_not_allowed"
  | "turn_limit_reached"
  | "token_limit_reached"
  | "material_not_visible"
  | "download_not_allowed"
  | "run_disabled"
  | "run_limit_reached"
  | "language_not_allowed"
  | "submission_limit_reached";

export interface StudentContext {
  uid: string;
  section?: string;
  extension?: Extension;
}

export interface AccessContext {
  /** Client IP as seen by the Cloud Function. */
  ip?: string;
  /** True when this session has unlocked the assignment with a valid lab code. */
  codeUnlocked: boolean;
}

export interface ResolveInput {
  courseDefaults: PermissionOverrides;
  labNetworks: readonly string[];
  assignment: Pick<Assignment, "status" | "window" | "latePolicy" | "permissions" | "audience">;
  questionOverrides?: PermissionOverrides;
  student: StudentContext;
  access: AccessContext;
  now: number;
}

export interface AccessDecision {
  permissions: ResolvedPermissions;
  window: EffectiveWindow;
  phase: Phase;
  /** Late penalty if the student submitted right now. */
  latePenaltyPctNow: number;
  /** Assignment published, student in audience, access checks pass. */
  canView: boolean;
  /** canView and the window is open or in its late period. */
  canAttempt: boolean;
  /** Reasons that block attempting, in check order. Empty when canAttempt. */
  denyReasons: DenyReason[];
}

/** Applies overrides level by level. Absent fields inherit. */
export function mergePermissions(
  base: ResolvedPermissions,
  ...levels: (PermissionOverrides | undefined)[]
): ResolvedPermissions {
  const result: ResolvedPermissions = { ...base };
  for (const level of levels) {
    if (!level) continue;
    for (const field of PERMISSION_FIELDS) {
      const value = level[field];
      if (value !== undefined) {
        (result as Record<string, unknown>)[field] = value;
      }
    }
  }
  return result;
}

export function inAudience(audience: Audience | undefined, student: StudentContext): boolean {
  if (!audience) return true;
  const sections = audience.sections ?? [];
  const uids = audience.uids ?? [];
  if (sections.length === 0 && uids.length === 0) return true;
  if (uids.includes(student.uid)) return true;
  return student.section !== undefined && sections.includes(student.section);
}

function accessReasons(
  permissions: ResolvedPermissions,
  access: AccessContext,
  labNetworks: readonly string[],
): DenyReason[] {
  const needsCode =
    permissions.accessMode === "lab_code" ||
    permissions.accessMode === "rotating_code" ||
    permissions.accessMode === "code_and_network";
  const needsNetwork =
    permissions.accessMode === "lab_network" || permissions.accessMode === "code_and_network";
  const reasons: DenyReason[] = [];
  if (needsNetwork && !ipInAnyCidr(access.ip, labNetworks)) reasons.push("network_not_allowed");
  if (needsCode && !access.codeUnlocked) reasons.push("access_code_required");
  return reasons;
}

export function resolveAccess(input: ResolveInput): AccessDecision {
  const permissions = mergePermissions(
    SYSTEM_DEFAULTS,
    input.courseDefaults,
    input.assignment.permissions,
    input.questionOverrides,
  );
  const window = effectiveWindow(input.assignment.window, input.student.extension);
  const phase = phaseAt(window, input.now);

  const viewReasons: DenyReason[] = [];
  if (input.assignment.status !== "published") viewReasons.push("assignment_not_published");
  if (!inAudience(input.assignment.audience, input.student)) viewReasons.push("not_in_audience");
  viewReasons.push(...accessReasons(permissions, input.access, input.labNetworks));

  const timeReasons: DenyReason[] = [];
  if (phase === "not_open") timeReasons.push("not_open_yet");
  if (phase === "closed") timeReasons.push("closed");

  const canView = viewReasons.length === 0;
  const denyReasons = [...viewReasons, ...timeReasons];

  return {
    permissions,
    window,
    phase,
    latePenaltyPctNow: latePenaltyPct(window, input.now, input.assignment.latePolicy),
    canView,
    canAttempt: denyReasons.length === 0,
    denyReasons,
  };
}

export interface Verdict {
  allowed: boolean;
  reasons: DenyReason[];
}

function verdict(decision: AccessDecision, extra: (DenyReason | false)[]): Verdict {
  const reasons = [...decision.denyReasons, ...extra.filter((r): r is DenyReason => r !== false)];
  return { allowed: reasons.length === 0, reasons };
}

export interface ChatUsage {
  turnsOnQuestion: number;
  tokensToday: number;
}

/** May the student send one more chat turn to `model` right now? */
export function canChat(decision: AccessDecision, model: ModelKey, usage: ChatUsage): Verdict {
  const p = decision.permissions;
  const llmOff = p.llmEnabled === "deny";
  return verdict(decision, [
    llmOff && "llm_disabled",
    !llmOff && !p.llmModels.includes(model) && "model_not_allowed",
    !llmOff && p.llmMaxTurns !== null && usage.turnsOnQuestion >= p.llmMaxTurns && "turn_limit_reached",
    !llmOff &&
      p.llmMaxTokensPerDay !== null &&
      usage.tokensToday >= p.llmMaxTokensPerDay &&
      "token_limit_reached",
  ]);
}

/** Models the chat picker should offer. Empty when chat is not allowed at all. */
export function allowedModels(decision: AccessDecision): ModelKey[] {
  if (!decision.canAttempt || decision.permissions.llmEnabled === "deny") return [];
  return [...decision.permissions.llmModels];
}

export function canRun(decision: AccessDecision, language: string, runsSoFar: number): Verdict {
  const p = decision.permissions;
  const runOff = p.editorRun === "deny";
  return verdict(decision, [
    runOff && "run_disabled",
    !runOff && !(p.languages as string[]).includes(language) && "language_not_allowed",
    !runOff && p.editorMaxRuns !== null && runsSoFar >= p.editorMaxRuns && "run_limit_reached",
  ]);
}

/**
 * Materials are readable whenever the student can view the assignment
 * context, even outside the time window, unless the permissions hide them.
 */
export function canViewMaterial(decision: AccessDecision, materialId: string): Verdict {
  const v = decision.permissions.materialsVisible;
  const visible = v.mode === "all" || (v.mode === "list" && v.ids.includes(materialId));
  const reasons: DenyReason[] = decision.denyReasons.filter(
    (r) => r !== "not_open_yet" && r !== "closed",
  );
  if (!visible) reasons.push("material_not_visible");
  return { allowed: reasons.length === 0, reasons };
}

export function canDownloadMaterial(decision: AccessDecision, materialId: string): Verdict {
  const view = canViewMaterial(decision, materialId);
  const reasons = [...view.reasons];
  if (decision.permissions.materialsDownload === "deny") reasons.push("download_not_allowed");
  return { allowed: reasons.length === 0, reasons };
}

export function canSubmit(
  decision: AccessDecision,
  submissionsSoFar: number,
  maxSubmissions: number | null,
): Verdict {
  return verdict(decision, [
    maxSubmissions !== null && submissionsSoFar >= maxSubmissions && "submission_limit_reached",
  ]);
}

/** Human-readable messages shown to students. Kept here so every surface says the same thing. */
export const DENY_MESSAGES: Record<DenyReason, string> = {
  assignment_not_published: "This assignment is not available.",
  not_in_audience: "This assignment is not assigned to you.",
  not_open_yet: "This assignment has not opened yet.",
  closed: "This assignment is closed.",
  access_code_required: "Enter the lab access code to open this assignment.",
  network_not_allowed: "This assignment can only be opened from the lab network.",
  llm_disabled: "AI assistance is turned off for this question.",
  model_not_allowed: "That model is not available for this question.",
  turn_limit_reached: "You have used all AI turns for this question.",
  token_limit_reached: "You have reached today's AI usage limit.",
  material_not_visible: "This material is not available for this question.",
  download_not_allowed: "This material can be viewed but not downloaded.",
  run_disabled: "Running code is turned off for this question.",
  run_limit_reached: "You have used all code runs for this question.",
  language_not_allowed: "That language is not allowed for this question.",
  submission_limit_reached: "You have used all allowed submissions.",
};
