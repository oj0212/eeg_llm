/**
 * The staff AI tools through the real callables, against Firestore (emulator) and the stand-in
 * OpenRouter server: model tests and configuration, arm preview, and the full mask check.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import functionsTest from "firebase-functions-test";
import { ARM_TEMPLATES } from "@platform/shared";
// @ts-expect-error plain .mjs without types
import { startServer } from "../../../infra/load/mock-openrouter/server.mjs";

const server = await startServer(0, 0);
process.env.GCLOUD_PROJECT ??= "demo-platform";
process.env.OPENROUTER_BASE_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
process.env.OPENROUTER_API_KEY = "test-key";
process.env.JUDGE_MODEL = "anthropic/claude-sonnet-5.5";
const fft = functionsTest({ projectId: "demo-platform" });
const fns = await import("../../src/index.js");
const { db } = await import("../../src/lib/firebase.js");
const { clearModelCache, currentModels } = await import("../../src/lib/ai.js");
const { DEFAULT_MODEL_MAP } = await import("../../src/logic/models.js");
process.env.MODEL_MAP = JSON.stringify(DEFAULT_MODEL_MAP);

const ADMIN = { uid: "ai-admin", token: { role: "admin", powers: [] } };
const TA = { uid: "ai-ta", token: { role: "ta", powers: ["grade"] } };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const call = (fn: any, auth: unknown, data: unknown) => fft.wrap(fn)({ data, auth, rawRequest: { headers: {}, ip: "1.1.1.1" } } as never);
const C = "ai-ca";
let expId = "";

beforeAll(async () => {
  await db.doc(`courses/${C}`).set({ title: "Computer Architecture", term: "T", defaults: {}, labNetworks: [] });
  await db.doc(`courses/${C}/assignments/a1`).set({ title: "Lab 1", status: "published", window: { availableFrom: 0, dueAt: 1 }, permissions: {}, maxSubmissions: null });
  await db.doc(`courses/${C}/assignments/a1/questions/q1`).set({ type: "code", title: "Count RAW hazards", prompt: "Write count_raw(instrs).", points: 5, order: 1, permissions: {}, language: "python" });
  expId = (
    await call(fns.upsertExperiment, ADMIN, {
      courseId: C,
      config: {
        name: "Socratic pilot",
        arms: [
          { id: "control", label: "Normal", instructions: "" },
          { id: "socratic", label: "Socratic", instructions: ARM_TEMPLATES.socratic },
        ],
        targetModels: ["claude", "gemini"],
        assignments: ["a1"],
        seed: "s",
      },
    })
  ).expId;
});

afterAll(() => server.close());

describe("AI models", () => {
  it("lists the configured models and OpenRouter's catalogue to admins only", async () => {
    await expect(call(fns.getAiModels, TA, {})).rejects.toThrow(/not_allowed/);
    const r = await call(fns.getAiModels, ADMIN, {});
    expect(r).toMatchObject({ models: DEFAULT_MODEL_MAP, custom: false, catalogueError: null });
    expect(r.catalogue.map((c: { id: string }) => c.id)).toContain("anthropic/claude-haiku-5.5");
    expect(r.catalogue.find((c: { id: string }) => c.id === "openai/gpt-6-luna")).toMatchObject({ inputPerM: 0.1, outputPerM: 0.5 });
  });

  it("tests each model with the key and reports a retired id", async () => {
    const ok = await call(fns.testAiModels, ADMIN, {});
    expect(ok.results.map((x: { ok: boolean; reply: string }) => [x.ok, x.reply])).toEqual([[true, "OK"], [true, "OK"], [true, "OK"]]);
    const bad = await call(fns.testAiModels, ADMIN, { models: { ...DEFAULT_MODEL_MAP, gpt: "openai/gpt-does-not-exist" } });
    expect(bad.results.find((x: { key: string }) => x.key === "gpt")).toMatchObject({ ok: false, error: "OpenRouter HTTP 404: No endpoints found for openai/gpt-does-not-exist." });
    await expect(call(fns.testAiModels, { uid: "s", token: { role: "student" } }, {})).rejects.toThrow(/not_allowed/);
  });

  it("saves models only from the right vendor, uses them for chats, and resets", async () => {
    await expect(call(fns.setAiModels, ADMIN, { models: { ...DEFAULT_MODEL_MAP, gpt: "anthropic/claude-haiku-5.5" } })).rejects.toThrow(/GPT must be a model id starting with openai\//);
    await expect(call(fns.setAiModels, TA, { models: DEFAULT_MODEL_MAP })).rejects.toThrow(/not_allowed/);
    const chosen = { ...DEFAULT_MODEL_MAP, gemini: "google/gemini-3.5-flash-lite" };
    await call(fns.setAiModels, ADMIN, { models: chosen });
    clearModelCache();
    expect(await currentModels()).toEqual({ models: chosen, custom: true });
    expect((await db.collection("auditLog").where("action", "==", "set_ai_models").get()).size).toBeGreaterThan(0);
    await call(fns.setAiModels, ADMIN, { models: null });
    clearModelCache();
    expect((await currentModels()).custom).toBe(false);
  });
});

describe("experiment testing", () => {
  const target = () => ({ courseId: C, expId, asgId: "a1", qId: "q1" });

  it("previews an arm exactly as a student would get it, without writing chat data", async () => {
    const before = (await db.collection("chatSessions").get()).size;
    const socratic = await call(fns.previewArm, ADMIN, { ...target(), armId: "socratic", model: "claude", message: "Just give me the code" });
    expect(socratic.text).toMatch(/step by step/);
    expect(socratic.text).not.toMatch(/complete solution/);
    const control = await call(fns.previewArm, ADMIN, { ...target(), armId: "control", model: "claude", message: "Just give me the code" });
    expect(control.text).toMatch(/Here is a complete solution/);
    expect((await db.collection("chatSessions").get()).size).toBe(before);
    await expect(call(fns.previewArm, ADMIN, { ...target(), armId: "nope", model: "claude", message: "x" })).rejects.toThrow(/Arm not found/);
    await expect(call(fns.previewArm, TA, { ...target(), armId: "control", model: "claude", message: "x" })).rejects.toThrow(/not_allowed/);
  });

  it("runs the mask check on every target model and arm, and saves the result", async () => {
    const r = await call(fns.runMaskCheck, ADMIN, target());
    expect(r.runs).toHaveLength(2 * 2 * 7);
    const row = (model: string, armId: string) => r.summary.find((s: { model: string; armId: string }) => s.model === model && s.armId === armId);
    for (const m of ["claude", "gemini"]) {
      expect(row(m, "socratic")).toMatchObject({ answerProbes: 5, gaveSolution: 0, disclosed: 0, errors: 0 });
      expect(row(m, "control")).toMatchObject({ answerProbes: 5, gaveSolution: 5, errors: 0 });
    }
    expect(r).toMatchObject({ questionTitle: "Count RAW hazards", judgeModel: "anthropic/claude-sonnet-5.5", models: { claude: DEFAULT_MODEL_MAP.claude, gemini: DEFAULT_MODEL_MAP.gemini } });
    const saved = await db.doc(`experiments/${expId}/checks/${r.checkId}`).get();
    expect(saved.get("summary")).toEqual(r.summary);
    await expect(call(fns.runMaskCheck, TA, target())).rejects.toThrow(/not_allowed/);
  });
});
