/**
 * The LLM gateway: the only path from a student to a model. Storage and the
 * model provider are passed in, so the whole flow is unit-tested with fakes
 * and the Firebase/OpenRouter adapters stay thin.
 *
 * Order matters for the research record:
 *   1. check consent, enrollment, permissions and quotas
 *   2. log a blocked attempt, or log the student's turn BEFORE calling the model
 *   3. stream the answer, then log it with full metadata even if it failed midway
 */
import { z } from "zod";
import {
  CONSENT_VERSION,
  ModelKey,
  canChat,
  istDayKey,
  resolveAccess,
  type Assignment,
  type ChatTurn,
  type DenyReason,
  type Extension,
  type PermissionOverrides,
  type StreamStatus,
} from "@platform/shared";
import type { ModelMap } from "./models.js";
import { DEFAULT_HISTORY_LIMITS, POLICY_REMINDER, buildMessages, buildSystemPrompt, estimateTokens, hashPrompt, type ChatMessage, type HistoryTurn } from "./prompt.js";
import type { ProviderEvent } from "./sse.js";

export const ChatRequest = z.object({
  courseId: z.string().min(1).max(60),
  asgId: z.string().min(1).max(60),
  qId: z.string().min(1).max(60),
  model: ModelKey,
  message: z.string().trim().min(1, "message is empty").max(8000, "message is too long (8000 characters max)"),
  /** Continue an existing chat; omit to start a new one. */
  sessionId: z.string().min(1).max(60).optional(),
  /** The student's current code; used only if llmContextCode allows it. */
  code: z.string().max(200_000).optional(),
  /** Browser session id used to check a lab-code unlock. */
  clientSessionId: z.string().min(8).max(80),
  /** Study mode (asgId is STUDY_ASG_ID): the page of the material the student has open. */
  page: z.number().int().min(1).max(5000).optional(),
});
export type ChatRequest = z.infer<typeof ChatRequest>;

export interface ChatContext {
  consentVersion: string | null;
  enrollment: { section?: string; extension?: Extension } | null;
  course: { title: string; defaults: PermissionOverrides; labNetworks: string[] };
  assignment: Pick<Assignment, "status" | "window" | "latePolicy" | "permissions" | "audience">;
  question: { title: string; prompt: string; permissions: PermissionOverrides; language?: string };
  unlockSessionId: string | null;
  /** The existing session, when the request names one. */
  session: { uid: string; courseId: string; asgId: string; qId: string } | null;
  history: HistoryTurn[];
  turnsOnQuestion: number;
  tokensToday: number;
  arm: { armId: string | null; expId: string | null; instructions: string | null };
  /** Study mode: the material and the text of the pages on screen. */
  material?: { title: string; page: number; pageCount: number; excerpt: string } | null;
  /** Study mode: the closed-book assessment that pauses study AI right now, if any. */
  studyPausedBy?: string | null;
}

/** A chat lock older than this is treated as abandoned (e.g. the function instance crashed). */
export const CHAT_LOCK_TTL_MS = 3 * 60 * 1000;

export function lockIsFree(lockedAt: number | null, now: number): boolean {
  return lockedAt === null || now - lockedAt >= CHAT_LOCK_TTL_MS;
}

export interface ChatStore {
  /** One answer at a time per student, so parallel requests cannot slip past turn and token limits. */
  acquireLock(uid: string, now: number): Promise<boolean>;
  releaseLock(uid: string): Promise<void>;
  load(uid: string, req: ChatRequest, day: string): Promise<ChatContext | null>;
  createSession(uid: string, req: ChatRequest, arm: { armId: string | null; expId: string | null }, now: number): Promise<string>;
  writeTurn(sessionId: string, turn: ChatTurn): Promise<string>;
  recordUsage(uid: string, req: ChatRequest, day: string, tokens: number, now: number): Promise<void>;
}

export interface ChatProvider {
  stream(modelId: string, messages: ChatMessage[], signal: AbortSignal): AsyncIterable<ProviderEvent>;
}

export interface GatewayDeps {
  store: ChatStore;
  provider: ChatProvider;
  models: ModelMap;
  now: () => number;
  ip: string | undefined;
  emit: (chunk: { type: "delta"; text: string } | { type: "session"; sessionId: string }) => Promise<unknown>;
  signal: AbortSignal;
}

export type GatewayReason = DenyReason | "not_found" | "consent_required" | "not_enrolled" | "invalid_session" | "busy" | "study_paused";

export type ChatResult =
  | {
      ok: true;
      sessionId: string;
      userTurnId: string;
      assistantTurnId: string;
      text: string;
      streamStatus: StreamStatus;
      tokensIn: number;
      tokensOut: number;
    }
  | { ok: false; reasons: GatewayReason[]; sessionId: string | null };

/** Reasons that mean the student should not see this assignment at all; not logged as research data. */
const SILENT_REASONS: GatewayReason[] = ["assignment_not_published", "not_in_audience"];

export async function handleChat(deps: GatewayDeps, uid: string, req: ChatRequest): Promise<ChatResult> {
  const startedAt = deps.now();
  const day = istDayKey(startedAt);
  const ctx = await deps.store.load(uid, req, day);
  if (!ctx) return { ok: false, reasons: ["not_found"], sessionId: null };
  // Without consent nothing is logged and nothing is sent to a model.
  if (ctx.consentVersion !== CONSENT_VERSION) return { ok: false, reasons: ["consent_required"], sessionId: null };
  if (!ctx.enrollment) return { ok: false, reasons: ["not_enrolled"], sessionId: null };
  if (ctx.studyPausedBy) return { ok: false, reasons: ["study_paused"], sessionId: null };
  if (
    req.sessionId !== undefined &&
    (!ctx.session ||
      ctx.session.uid !== uid ||
      ctx.session.courseId !== req.courseId ||
      ctx.session.asgId !== req.asgId ||
      ctx.session.qId !== req.qId)
  ) {
    return { ok: false, reasons: ["invalid_session"], sessionId: null };
  }

  const decision = resolveAccess({
    courseDefaults: ctx.course.defaults,
    labNetworks: ctx.course.labNetworks,
    assignment: ctx.assignment,
    questionOverrides: ctx.question.permissions,
    student: { uid, section: ctx.enrollment.section, extension: ctx.enrollment.extension },
    access: { ip: deps.ip, codeUnlocked: ctx.unlockSessionId !== null && ctx.unlockSessionId === req.clientSessionId },
    now: startedAt,
  });
  const verdict = canChat(decision, req.model, { turnsOnQuestion: ctx.turnsOnQuestion, tokensToday: ctx.tokensToday });

  if (verdict.reasons.some((r) => SILENT_REASONS.includes(r))) {
    return { ok: false, reasons: verdict.reasons, sessionId: null };
  }

  const sessionId = req.sessionId ?? (await deps.store.createSession(uid, req, { armId: ctx.arm.armId, expId: ctx.arm.expId }, startedAt));
  if (req.sessionId === undefined) await deps.emit({ type: "session", sessionId });

  const baseTurn = {
    uid,
    courseId: req.courseId,
    asgId: req.asgId,
    qId: req.qId,
    sessionId,
    modelChosen: req.model,
    permissionSnapshot: decision.permissions,
    replyTo: null,
    ...(ctx.material ? { studyPage: ctx.material.page } : {}),
  };

  if (!verdict.allowed) {
    await deps.store.writeTurn(sessionId, {
      ...baseTurn,
      role: "blocked",
      text: req.message,
      providerModelId: null,
      systemPromptHash: null,
      tokensIn: 0,
      tokensOut: 0,
      latencyMs: null,
      blockReasons: verdict.reasons,
      streamStatus: null,
      ts: startedAt,
    });
    return { ok: false, reasons: verdict.reasons, sessionId };
  }

  if (!(await deps.store.acquireLock(uid, startedAt))) {
    return { ok: false, reasons: ["busy"], sessionId };
  }
  try {
    return await answer(deps, uid, req, ctx, decision, sessionId, baseTurn, startedAt, day);
  } finally {
    await deps.store.releaseLock(uid);
  }
}

async function answer(
  deps: GatewayDeps,
  uid: string,
  req: ChatRequest,
  ctx: ChatContext,
  decision: ReturnType<typeof resolveAccess>,
  sessionId: string,
  baseTurn: Omit<ChatTurn, "role" | "text" | "providerModelId" | "systemPromptHash" | "tokensIn" | "tokensOut" | "latencyMs" | "blockReasons" | "streamStatus" | "ts">,
  startedAt: number,
  day: string,
): Promise<ChatResult> {
  const p = decision.permissions;
  const system = buildSystemPrompt({
    courseTitle: ctx.course.title,
    questionTitle: ctx.question.title,
    questionPrompt: p.llmContextQuestion === "allow" ? ctx.question.prompt : undefined,
    code:
      p.llmContextCode === "allow" && req.code !== undefined
        ? { language: ctx.question.language ?? p.languages[0]!, text: req.code }
        : undefined,
    armInstructions: ctx.arm.instructions,
    material: ctx.material ?? undefined,
  });
  const promptHash = hashPrompt(system);
  const providerModelId = deps.models[req.model];
  const messages = buildMessages(
    system,
    req.sessionId ? ctx.history : [],
    req.message,
    DEFAULT_HISTORY_LIMITS,
    ctx.arm.instructions ? POLICY_REMINDER : null,
  );

  const userTurnId = await deps.store.writeTurn(sessionId, {
    ...baseTurn,
    role: "user",
    text: req.message,
    providerModelId,
    systemPromptHash: promptHash,
    tokensIn: 0,
    tokensOut: 0,
    latencyMs: null,
    blockReasons: [],
    streamStatus: null,
    ts: startedAt,
  });

  let text = "";
  let status: StreamStatus = "complete";
  let usage: { promptTokens: number; completionTokens: number } | null = null;
  let answeredBy = providerModelId;
  let firstTokenAt: number | null = null;
  let sawAny = false;
  let providerError: string | null = null;
  try {
    for await (const event of deps.provider.stream(providerModelId, messages, deps.signal)) {
      sawAny = true;
      if (event.type === "delta") {
        if (firstTokenAt === null) firstTokenAt = deps.now();
        text += event.text;
        await deps.emit({ type: "delta", text: event.text });
      } else if (event.type === "usage") {
        usage = event;
      } else if (event.type === "model") {
        answeredBy = event.id;
      } else if (event.type === "error") {
        status = "provider_error";
        providerError = event.message;
        break;
      }
    }
  } catch (err) {
    status = deps.signal.aborted ? "interrupted" : "provider_error";
    if (!deps.signal.aborted) providerError = err instanceof Error ? err.message : String(err);
  }
  if (status === "complete" && deps.signal.aborted) status = "interrupted";
  // No answer text at all means the model never started answering, whatever the provider sent.
  if (status === "provider_error" && (!sawAny || text === "")) status = "not_started";

  const tokensIn = usage?.promptTokens ?? estimateTokens(messages.map((m) => m.content).join(""));
  const tokensOut = usage?.completionTokens ?? estimateTokens(text);
  const assistantTurnId = await deps.store.writeTurn(sessionId, {
    ...baseTurn,
    role: "assistant",
    text,
    providerModelId: answeredBy,
    systemPromptHash: promptHash,
    tokensIn,
    tokensOut,
    latencyMs: firstTokenAt === null ? null : firstTokenAt - startedAt,
    blockReasons: [],
    streamStatus: status,
    providerError,
    // Strictly after the user turn, so history ordered by ts never puts an answer before its question.
    ts: Math.max(deps.now(), startedAt + 1),
    replyTo: userTurnId,
  });
  await deps.store.recordUsage(uid, req, day, tokensIn + tokensOut, deps.now());

  return { ok: true, sessionId, userTurnId, assistantTurnId, text, streamStatus: status, tokensIn, tokensOut };
}

export const GATEWAY_MESSAGES: Record<Exclude<GatewayReason, DenyReason>, string> = {
  not_found: "This question was not found.",
  consent_required: "Please accept the data consent notice before using AI assistance.",
  not_enrolled: "You are not enrolled in this course.",
  invalid_session: "This chat cannot be continued. Start a new chat.",
  busy: "Wait for the current answer to finish before sending another message.",
  study_paused: "AI help on course materials is paused while a closed-book assessment is open.",
};
