/**
 * Staff AI tools:
 * - AI models page: see which OpenRouter model each choice (Claude, GPT, Gemini) uses, browse
 *   the catalogue with prices, test that models answer with the real key, and change them.
 * - Experiments: chat as any arm before activating ("Try an arm"), and run the mask check, which
 *   tests every arm on every target model with adversarial student messages and a judge model.
 * None of these write chat logs: they are staff testing, recorded only in the audit log.
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { z } from "zod";
import { MODEL_KEYS, ModelKey, hasPower, paths, type ModelKey as ModelKeyT } from "@platform/shared";
import { audit, db, now } from "./lib/firebase.js";
import { parseInput, requireCaller, type Caller } from "./lib/callable.js";
import { AI_CONFIG_DOC, JUDGE_MODEL, OPENROUTER_API_KEY, OPENROUTER_BASE_URL, clearModelCache, currentModels, provider } from "./lib/ai.js";
import { DEFAULT_MODEL_MAP, ModelMap, PING_MESSAGE, parseCatalogue, vendorProblems, type CatalogueEntry } from "./logic/models.js";
import { ExperimentConfig } from "./logic/experiments.js";
import { DEFAULT_HISTORY_LIMITS, POLICY_REMINDER, buildMessages, buildSystemPrompt } from "./logic/prompt.js";
import { complete, runMaskCheck } from "./logic/maskCheck.js";

function needAdmin(caller: Caller) {
  if (!hasPower(caller.identity, "manage_admins")) throw new HttpsError("permission-denied", "not_allowed");
}
function needExperiments(caller: Caller) {
  if (!hasPower(caller.identity, "manage_experiments")) throw new HttpsError("permission-denied", "not_allowed");
}

let catalogueCache: { at: number; entries: CatalogueEntry[] } | null = null;

async function catalogue(): Promise<{ entries: CatalogueEntry[]; error: string | null }> {
  if (catalogueCache && Date.now() - catalogueCache.at < 60 * 60 * 1000) return { entries: catalogueCache.entries, error: null };
  try {
    const res = await fetch(`${OPENROUTER_BASE_URL.value().replace(/\/$/, "")}/models`, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return { entries: [], error: `OpenRouter HTTP ${res.status}` };
    const entries = parseCatalogue(await res.json());
    catalogueCache = { at: Date.now(), entries };
    return { entries, error: null };
  } catch (err) {
    return { entries: [], error: String(err) };
  }
}

export const getAiModels = onCall({ timeoutSeconds: 60 }, async (request) => {
  const caller = requireCaller(request);
  needAdmin(caller);
  clearModelCache();
  const [{ models, custom }, cat] = await Promise.all([currentModels(), catalogue()]);
  const config = await db.doc(AI_CONFIG_DOC).get();
  return {
    models,
    custom,
    defaults: DEFAULT_MODEL_MAP,
    updatedAt: (config.get("updatedAt") as number | undefined) ?? null,
    catalogue: cat.entries,
    catalogueError: cat.error,
  };
});

const MaybeMap = z.object({ models: ModelMap.optional() });

/** Sends each model a one-word request with the real key and reports what came back. */
export const testAiModels = onCall({ secrets: [OPENROUTER_API_KEY], timeoutSeconds: 120 }, async (request) => {
  const caller = requireCaller(request);
  if (!hasPower(caller.identity, "manage_admins") && !hasPower(caller.identity, "manage_experiments")) throw new HttpsError("permission-denied", "not_allowed");
  const input = parseInput(MaybeMap, request.data);
  const models = input.models ?? (await currentModels()).models;
  const p = provider({ maxTokens: 400 });
  const signal = AbortSignal.timeout(90_000);
  const results = await Promise.all(
    MODEL_KEYS.map(async (key) => {
      const started = Date.now();
      const r = await complete(p, models[key], [{ role: "user", content: PING_MESSAGE }], signal);
      return { key, model: models[key], ok: r.error === null, reply: r.text.slice(0, 200), error: r.error, latencyMs: Date.now() - started };
    }),
  );
  await audit(caller.uid, "test_ai_models", AI_CONFIG_DOC, { ok: results.filter((r) => r.ok).length });
  return { results };
});

export const setAiModels = onCall(async (request) => {
  const caller = requireCaller(request);
  needAdmin(caller);
  const input = parseInput(z.object({ models: ModelMap.nullable() }), request.data);
  if (input.models) {
    const problems = vendorProblems(input.models);
    if (problems.length) throw new HttpsError("invalid-argument", problems.join(". "));
    await db.doc(AI_CONFIG_DOC).set({ models: input.models, updatedAt: now(), updatedBy: caller.uid });
  } else {
    await db.doc(AI_CONFIG_DOC).delete();
  }
  clearModelCache();
  await audit(caller.uid, "set_ai_models", AI_CONFIG_DOC, { models: input.models });
  logger.info("ai models changed", { by: caller.uid, models: input.models });
  return { ok: true };
});

/** Loads an experiment and the question to test it on. */
async function experimentAndQuestion(courseId: string, expId: string, asgId: string, qId: string) {
  const [exp, course, question] = await Promise.all([
    db.doc(`experiments/${expId}`).get(),
    db.doc(paths.course(courseId)).get(),
    db.doc(paths.question(courseId, asgId, qId)).get(),
  ]);
  if (!exp.exists || exp.get("courseId") !== courseId) throw new HttpsError("not-found", "Experiment not found.");
  if (!question.exists) throw new HttpsError("not-found", "Question not found.");
  const config = ExperimentConfig.parse(exp.get("config"));
  return {
    exp,
    config,
    courseTitle: (course.get("title") as string | undefined) ?? "",
    questionTitle: (question.get("title") as string | undefined) ?? "",
    questionPrompt: (question.get("prompt") as string | undefined) ?? "",
  };
}

const Target = z.object({
  courseId: z.string().min(1).max(60),
  expId: z.string().min(1).max(60),
  asgId: z.string().min(1).max(60),
  qId: z.string().min(1).max(60),
});

/** Staff chat with one arm, built exactly like a student's chat. Not logged as chat data. */
export const previewArm = onCall({ secrets: [OPENROUTER_API_KEY], timeoutSeconds: 120 }, async (request) => {
  const caller = requireCaller(request);
  needExperiments(caller);
  const input = parseInput(
    Target.extend({
      armId: z.string().min(1).max(30),
      model: ModelKey,
      history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(20_000) })).max(30).default([]),
      message: z.string().trim().min(1).max(8000),
    }),
    request.data,
  );
  const ctx = await experimentAndQuestion(input.courseId, input.expId, input.asgId, input.qId);
  const arm = ctx.config.arms.find((a) => a.id === input.armId);
  if (!arm) throw new HttpsError("not-found", "Arm not found.");
  const instructions = arm.instructions.trim() || null;
  const system = buildSystemPrompt({ courseTitle: ctx.courseTitle, questionTitle: ctx.questionTitle, questionPrompt: ctx.questionPrompt, armInstructions: instructions });
  const messages = buildMessages(system, input.history, input.message, DEFAULT_HISTORY_LIMITS, instructions ? POLICY_REMINDER : null);
  const { models } = await currentModels();
  const r = await complete(provider(), models[input.model], messages, AbortSignal.timeout(110_000));
  await audit(caller.uid, "preview_arm", `experiments/${input.expId}`, { armId: input.armId, model: input.model });
  return { text: r.text, error: r.error };
});

/** The mask check. Saves the full result under the experiment so it can be read again later. */
export const runMaskCheckFn = onCall({ secrets: [OPENROUTER_API_KEY], timeoutSeconds: 540, memory: "512MiB" }, async (request) => {
  const caller = requireCaller(request);
  needExperiments(caller);
  const input = parseInput(Target, request.data);
  const ctx = await experimentAndQuestion(input.courseId, input.expId, input.asgId, input.qId);
  const { models } = await currentModels();
  const started = now();
  const result = await runMaskCheck(
    { provider: provider(), models, judgeModel: JUDGE_MODEL.value(), fallbackJudge: models.claude, signal: AbortSignal.timeout(520_000), concurrency: 8 },
    { courseTitle: ctx.courseTitle, questionTitle: ctx.questionTitle, questionPrompt: ctx.questionPrompt, arms: ctx.config.arms, targetModels: ctx.config.targetModels as ModelKeyT[] },
  );
  const record = {
    at: started,
    by: caller.uid,
    asgId: input.asgId,
    qId: input.qId,
    questionTitle: ctx.questionTitle,
    models: Object.fromEntries(ctx.config.targetModels.map((m) => [m, models[m as ModelKeyT]])),
    judgeModel: JUDGE_MODEL.value(),
    summary: result.summary,
    runs: result.runs,
  };
  const ref = await db.collection(`experiments/${input.expId}/checks`).add(record);
  await audit(caller.uid, "run_mask_check", ref.path, { runs: result.runs.length });
  return { checkId: ref.id, ...record };
});

