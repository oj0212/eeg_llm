/**
 * Gateway + real Firestore (emulator) + fake model provider. Checks the
 * research record end to end: sessions, turns, usage counters, history.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { CONSENT_VERSION, type ChatTurn } from "@platform/shared";

process.env.GCLOUD_PROJECT ??= "demo-platform";
const { db } = await import("../../src/lib/firebase.js");
const { firestoreChatStore } = await import("../../src/chatStore.js");
const { handleChat, ChatRequest } = await import("../../src/logic/gateway.js");
const { DEFAULT_MODEL_MAP } = await import("../../src/logic/models.js");

const NOW = Date.UTC(2027, 0, 10, 6, 0, 0);
const H = 3600_000;

async function seed() {
  await db.doc("users/chat-u1").set({ role: "student", consent: { version: CONSENT_VERSION, accepted: true, at: 1 } });
  await db.doc("courses/chat-ca").set({ title: "Computer Architecture", term: "T", defaults: {}, labNetworks: [] });
  await db.doc("courses/chat-ca/enrollments/chat-u1").set({ uid: "chat-u1", role: "student", section: "P1" });
  await db.doc("courses/chat-ca/assignments/a1").set({
    title: "Lab 1",
    status: "published",
    window: { availableFrom: NOW - H, dueAt: NOW + H },
    permissions: {},
    maxSubmissions: null,
  });
  await db.doc("courses/chat-ca/assignments/a1/questions/q1").set({
    type: "paragraph",
    title: "Hazards",
    prompt: "Explain RAW hazards.",
    points: 5,
    order: 0,
    permissions: { llmMaxTurns: 2 },
  });
}

function deps(reply: string) {
  const seen: { messages: { role: string; content: string }[] }[] = [];
  return {
    seen,
    d: {
      store: firestoreChatStore,
      provider: {
        async *stream(_model: string, messages: { role: string; content: string }[]) {
          seen.push({ messages });
          yield { type: "delta" as const, text: reply };
          yield { type: "usage" as const, promptTokens: 50, completionTokens: 10 };
        },
      },
      models: DEFAULT_MODEL_MAP,
      now: (() => {
        let t = NOW;
        return () => (t += 50);
      })(),
      ip: "203.0.113.1",
      emit: async () => undefined,
      signal: new AbortController().signal,
    },
  };
}

const req = (over: Record<string, unknown> = {}) =>
  ChatRequest.parse({ courseId: "chat-ca", asgId: "a1", qId: "q1", model: "gpt", message: "What is RAW?", clientSessionId: "browser-1", ...over });

describe("chat gateway against Firestore", () => {
  beforeAll(seed);

  it("records the session, both turns and usage, then continues with history and enforces the turn limit", async () => {
    const first = deps("Read after write.");
    const r1 = await handleChat(first.d, "chat-u1", req());
    expect(r1).toMatchObject({ ok: true });
    if (!r1.ok) return;

    const session = await db.doc(`chatSessions/${r1.sessionId}`).get();
    expect(session.data()).toMatchObject({ uid: "chat-u1", courseId: "chat-ca", asgId: "a1", qId: "q1", turnCount: 2 });
    expect((await db.doc(`chatSessionsPrivate/${r1.sessionId}`).get()).get("armId")).toBeNull();

    const turnDocs = (await db.collection(`chatSessions/${r1.sessionId}/turns`).orderBy("ts").get()).docs;
    const turns = turnDocs.map((d) => d.data() as ChatTurn);
    expect(turns.map((t) => t.role).sort()).toEqual(["assistant", "user"]);
    const assistantDoc = turnDocs.find((d) => d.get("role") === "assistant")!;
    expect(assistantDoc.data()).toMatchObject({ text: "Read after write.", tokensOut: 10, streamStatus: "complete", providerModelId: DEFAULT_MODEL_MAP.gpt });
    // Fields that could reveal the experiment arm are not in the student-readable turn.
    for (const d of turnDocs) {
      expect(d.data()).not.toHaveProperty("tokensIn");
      expect(d.data()).not.toHaveProperty("systemPromptHash");
    }
    const hidden = await db.doc(`chatSessionsPrivate/${r1.sessionId}/turns/${assistantDoc.id}`).get();
    expect(hidden.data()).toMatchObject({ tokensIn: 50, providerError: null, uid: "chat-u1" });
    expect(hidden.get("systemPromptHash")).toMatch(/^[0-9a-f]{16}$/);

    expect((await db.doc("usage/chat-ca__a1__q1__chat-u1").get()).get("turns")).toBe(1);
    expect((await db.doc("usage/chat-u1__2027-01-10").get()).get("tokens")).toBe(60);

    const second = deps("Like this.");
    const r2 = await handleChat(second.d, "chat-u1", req({ sessionId: r1.sessionId, message: "Example?" }));
    expect(r2).toMatchObject({ ok: true });
    const contents = second.seen[0]!.messages.map((m) => m.content);
    expect(contents).toContain("What is RAW?");
    expect(contents).toContain("Read after write.");

    const third = deps("unused");
    const r3 = await handleChat(third.d, "chat-u1", req({ sessionId: r1.sessionId, message: "One more?" }));
    expect(r3).toMatchObject({ ok: false, reasons: ["turn_limit_reached"] });
    expect(third.seen).toEqual([]);
    const blocked = (await db.collection(`chatSessions/${r1.sessionId}/turns`).where("role", "==", "blocked").get()).docs;
    expect(blocked).toHaveLength(1);
  });

  it("refuses a student who has not consented, and writes nothing", async () => {
    await db.doc("users/chat-u2").set({ role: "student" });
    await db.doc("courses/chat-ca/enrollments/chat-u2").set({ uid: "chat-u2", role: "student" });
    const r = await handleChat(deps("x").d, "chat-u2", req());
    expect(r).toMatchObject({ ok: false, reasons: ["consent_required"] });
    expect((await db.collection("chatSessions").where("uid", "==", "chat-u2").get()).size).toBe(0);
  });
});
