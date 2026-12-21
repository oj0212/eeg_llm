import { describe, expect, it } from "vitest";
import { CONSENT_VERSION, type ChatTurn } from "@platform/shared";
import {
  ChatRequest,
  GATEWAY_MESSAGES,
  handleChat,
  type ChatContext,
  type ChatProvider,
  type ChatStore,
  type GatewayDeps,
} from "../../src/logic/gateway.js";
import { DEFAULT_MODEL_MAP } from "../../src/logic/models.js";
import type { ChatMessage } from "../../src/logic/prompt.js";
import type { ProviderEvent } from "../../src/logic/sse.js";

const H = 3600_000;
const NOW = Date.UTC(2027, 0, 10, 6, 0, 0);

function context(over: Partial<ChatContext> = {}): ChatContext {
  return {
    consentVersion: CONSENT_VERSION,
    enrollment: { section: "P1" },
    course: { title: "Computer Architecture", defaults: {}, labNetworks: ["10.20.0.0/16"] },
    assignment: {
      status: "published",
      window: { availableFrom: NOW - H, dueAt: NOW + H },
      permissions: {},
    },
    question: { title: "Hazards", prompt: "Explain RAW hazards.", permissions: {}, language: "python" },
    unlockSessionId: null,
    session: null,
    history: [],
    turnsOnQuestion: 0,
    tokensToday: 0,
    arm: { armId: null, expId: null, instructions: null },
    ...over,
  };
}

class FakeStore implements ChatStore {
  turns: { sessionId: string; turn: ChatTurn }[] = [];
  sessions: { uid: string; armId: string | null; expId: string | null }[] = [];
  usage: { uid: string; day: string; tokens: number }[] = [];
  locked = new Set<string>();
  lockCalls: string[] = [];
  constructor(private ctx: ChatContext | null) {}
  async acquireLock(uid: string) {
    this.lockCalls.push(`acquire:${uid}`);
    if (this.locked.has(uid)) return false;
    this.locked.add(uid);
    return true;
  }
  async releaseLock(uid: string) {
    this.lockCalls.push(`release:${uid}`);
    this.locked.delete(uid);
  }
  async load() {
    return this.ctx;
  }
  async createSession(uid: string, _req: ChatRequest, arm: { armId: string | null; expId: string | null }) {
    this.sessions.push({ uid, ...arm });
    return `s${this.sessions.length}`;
  }
  async writeTurn(sessionId: string, turn: ChatTurn) {
    this.turns.push({ sessionId, turn });
    return `t${this.turns.length}`;
  }
  async recordUsage(uid: string, _req: ChatRequest, day: string, tokens: number) {
    this.usage.push({ uid, day, tokens });
  }
}

function provider(events: ProviderEvent[] | (() => AsyncIterable<ProviderEvent>)): ChatProvider & { calls: { model: string; messages: ChatMessage[] }[] } {
  const calls: { model: string; messages: ChatMessage[] }[] = [];
  return {
    calls,
    stream(model, messages) {
      calls.push({ model, messages });
      if (typeof events === "function") return events();
      return (async function* () {
        for (const e of events) yield e;
      })();
    },
  };
}

const okEvents: ProviderEvent[] = [
  { type: "model", id: "anthropic/claude-haiku-4.5-20251001" },
  { type: "delta", text: "A RAW hazard " },
  { type: "delta", text: "is..." },
  { type: "usage", promptTokens: 120, completionTokens: 30 },
  { type: "done" },
];

function request(over: Partial<ChatRequest> = {}): ChatRequest {
  return ChatRequest.parse({
    courseId: "comp-arch",
    asgId: "a1",
    qId: "q1",
    model: "claude",
    message: "What is a RAW hazard?",
    clientSessionId: "browser-session-1",
    ...over,
  });
}

function deps(store: ChatStore, prov: ChatProvider, over: Partial<GatewayDeps> = {}) {
  const emitted: unknown[] = [];
  let t = NOW;
  const d: GatewayDeps = {
    store,
    provider: prov,
    models: DEFAULT_MODEL_MAP,
    now: () => (t += 100),
    ip: "203.0.113.5",
    emit: async (c) => emitted.push(c),
    signal: new AbortController().signal,
    ...over,
  };
  return { d, emitted };
}

describe("ChatRequest", () => {
  it("trims and validates the message", () => {
    expect(ChatRequest.safeParse({ ...request(), message: "   " }).success).toBe(false);
    expect(ChatRequest.safeParse({ ...request(), message: "x".repeat(8001) }).success).toBe(false);
    expect(ChatRequest.safeParse({ ...request(), model: "llama" }).success).toBe(false);
  });
});

describe("handleChat: happy path", () => {
  it("logs the user turn before calling the model, streams, then logs the answer with metadata", async () => {
    const store = new FakeStore(context());
    const prov = provider(okEvents);
    const { d, emitted } = deps(store, prov);
    const r = await handleChat(d, "u1", request());

    expect(r).toMatchObject({ ok: true, sessionId: "s1", userTurnId: "t1", assistantTurnId: "t2", text: "A RAW hazard is...", streamStatus: "complete", tokensIn: 120, tokensOut: 30 });
    expect(emitted).toEqual([
      { type: "session", sessionId: "s1" },
      { type: "delta", text: "A RAW hazard " },
      { type: "delta", text: "is..." },
    ]);
    expect(prov.calls[0]!.model).toBe(DEFAULT_MODEL_MAP.claude);

    const [user, assistant] = store.turns.map((t) => t.turn);
    expect(user).toMatchObject({ role: "user", text: "What is a RAW hazard?", uid: "u1", qId: "q1", modelChosen: "claude", streamStatus: null });
    expect(user!.systemPromptHash).toMatch(/^[0-9a-f]{16}$/);
    expect(user!.permissionSnapshot?.llmEnabled).toBe("allow");
    expect(assistant).toMatchObject({
      role: "assistant",
      providerModelId: "anthropic/claude-haiku-4.5-20251001",
      tokensIn: 120,
      tokensOut: 30,
      streamStatus: "complete",
      replyTo: "t1",
      systemPromptHash: user!.systemPromptHash,
    });
    expect(assistant!.latencyMs).toBeGreaterThan(0);
    expect(store.usage).toEqual([{ uid: "u1", day: "2027-01-10", tokens: 150 }]);
  });

  it("sends the question text by default but not the code", async () => {
    const store = new FakeStore(context());
    const prov = provider(okEvents);
    await handleChat(deps(store, prov).d, "u1", request({ code: "print('secret')" }));
    const system = prov.calls[0]!.messages[0]!.content;
    expect(system).toContain("Explain RAW hazards.");
    expect(system).not.toContain("secret");
  });

  it("includes code when llmContextCode is allowed, and hides the question when llmContextQuestion is denied", async () => {
    const store = new FakeStore(context({ question: { title: "Q", prompt: "Hidden prompt", permissions: { llmContextCode: "allow", llmContextQuestion: "deny" } } }));
    const prov = provider(okEvents);
    await handleChat(deps(store, prov).d, "u1", request({ code: "x = 1" }));
    const system = prov.calls[0]!.messages[0]!.content;
    expect(system).toContain("current python code");
    expect(system).not.toContain("Hidden prompt");
  });

  it("continues an existing session with its history and does not announce a new session", async () => {
    const store = new FakeStore(
      context({
        session: { uid: "u1", courseId: "comp-arch", asgId: "a1", qId: "q1" },
        history: [
          { role: "user", text: "earlier question" },
          { role: "assistant", text: "earlier answer" },
        ],
      }),
    );
    const prov = provider(okEvents);
    const { d, emitted } = deps(store, prov);
    const r = await handleChat(d, "u1", request({ sessionId: "existing" }));
    expect(r.ok && r.sessionId).toBe("existing");
    expect(store.sessions).toEqual([]);
    expect(emitted.some((e) => (e as { type: string }).type === "session")).toBe(false);
    expect(prov.calls[0]!.messages.map((m) => m.content)).toContain("earlier answer");
  });

  it("ignores loaded history for a new session", async () => {
    const store = new FakeStore(context({ history: [{ role: "user", text: "stale" }] }));
    const prov = provider(okEvents);
    await handleChat(deps(store, prov).d, "u1", request());
    expect(prov.calls[0]!.messages).toHaveLength(2);
  });

  it("re-states the arm's policy before the newest message in a continuing chat, and only for arms with one", async () => {
    const history = [
      { role: "user" as const, text: "q1" },
      { role: "assistant" as const, text: "a1" },
    ];
    const session = { uid: "u1", courseId: "comp-arch", asgId: "a1", qId: "q1" };
    const armed = provider(okEvents);
    await handleChat(deps(new FakeStore(context({ session, history, arm: { armId: "socratic", expId: "e1", instructions: "Guide only." } })), armed).d, "u1", request({ sessionId: "s" }));
    const roles = armed.calls[0]!.messages.map((m) => m.role);
    expect(roles).toEqual(["system", "user", "assistant", "system", "user"]);
    const control = provider(okEvents);
    await handleChat(deps(new FakeStore(context({ session, history })), control).d, "u1", request({ sessionId: "s" }));
    expect(control.calls[0]!.messages.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
  });

  it("passes the experiment arm to the session and the prompt", async () => {
    const store = new FakeStore(context({ arm: { armId: "socratic", expId: "e1", instructions: "Ask guiding questions; never give the final answer." } }));
    const prov = provider(okEvents);
    await handleChat(deps(store, prov).d, "u1", request());
    expect(store.sessions[0]).toMatchObject({ armId: "socratic", expId: "e1" });
    expect(prov.calls[0]!.messages[0]!.content).toContain("never give the final answer");
  });

  it("timestamps the answer strictly after the question, even with a frozen clock", async () => {
    const store = new FakeStore(context());
    await handleChat(deps(store, provider(okEvents), { now: () => NOW }).d, "u1", request());
    const [user, assistant] = store.turns.map((t) => t.turn);
    expect(user!.ts).toBe(NOW);
    expect(assistant!.ts).toBe(NOW + 1);
  });

  it("estimates tokens when the provider reports no usage", async () => {
    const store = new FakeStore(context());
    const r = await handleChat(deps(store, provider([{ type: "delta", text: "12345678" }])).d, "u1", request());
    expect(r.ok && r.tokensOut).toBe(2);
    expect(r.ok && r.tokensIn).toBeGreaterThan(0);
  });

  it("accepts a lab-code unlock from the same browser session only", async () => {
    const asg = { status: "published" as const, window: { availableFrom: NOW - H, dueAt: NOW + H }, permissions: { accessMode: "lab_code" as const } };
    const same = await handleChat(deps(new FakeStore(context({ assignment: asg, unlockSessionId: "browser-session-1" })), provider(okEvents)).d, "u1", request());
    expect(same.ok).toBe(true);
    const other = await handleChat(deps(new FakeStore(context({ assignment: asg, unlockSessionId: "another-browser" })), provider(okEvents)).d, "u1", request());
    expect(other).toMatchObject({ ok: false, reasons: ["access_code_required"] });
  });
});

describe("handleChat: refusals", () => {
  it("returns not_found when the question does not exist", async () => {
    expect(await handleChat(deps(new FakeStore(null), provider([])).d, "u1", request())).toEqual({ ok: false, reasons: ["not_found"], sessionId: null });
  });

  it.each([null, "2020-01"])("refuses without current consent (%s) and logs nothing", async (consentVersion) => {
    const store = new FakeStore(context({ consentVersion }));
    const prov = provider(okEvents);
    expect(await handleChat(deps(store, prov).d, "u1", request())).toMatchObject({ ok: false, reasons: ["consent_required"] });
    expect(store.turns).toEqual([]);
    expect(prov.calls).toEqual([]);
  });

  it("refuses students not enrolled, without logging", async () => {
    const store = new FakeStore(context({ enrollment: null }));
    expect(await handleChat(deps(store, provider(okEvents)).d, "u1", request())).toMatchObject({ reasons: ["not_enrolled"] });
    expect(store.turns).toEqual([]);
  });

  it.each([
    ["missing", null],
    ["someone else's", { uid: "u2", courseId: "comp-arch", asgId: "a1", qId: "q1" }],
    ["another course", { uid: "u1", courseId: "other", asgId: "a1", qId: "q1" }],
    ["another assignment", { uid: "u1", courseId: "comp-arch", asgId: "a2", qId: "q1" }],
    ["another question", { uid: "u1", courseId: "comp-arch", asgId: "a1", qId: "q2" }],
  ])("refuses to continue a %s session", async (_label, session) => {
    const store = new FakeStore(context({ session }));
    expect(await handleChat(deps(store, provider(okEvents)).d, "u1", request({ sessionId: "s9" }))).toMatchObject({ reasons: ["invalid_session"] });
    expect(store.turns).toEqual([]);
  });

  it("logs a blocked attempt when AI is off for the question, and never calls the model", async () => {
    const store = new FakeStore(context({ question: { title: "Q", prompt: "P", permissions: { llmEnabled: "deny" } } }));
    const prov = provider(okEvents);
    const { d, emitted } = deps(store, prov);
    const r = await handleChat(d, "u1", request());
    expect(r).toEqual({ ok: false, reasons: ["llm_disabled"], sessionId: "s1" });
    expect(prov.calls).toEqual([]);
    expect(store.turns).toHaveLength(1);
    expect(store.turns[0]!.turn).toMatchObject({ role: "blocked", text: "What is a RAW hazard?", blockReasons: ["llm_disabled"], tokensIn: 0 });
    expect(emitted).toEqual([{ type: "session", sessionId: "s1" }]);
    expect(store.usage).toEqual([]);
  });

  it("logs blocked attempts for model, turn-limit and token-limit refusals", async () => {
    const cases: [Partial<ChatContext>, string][] = [
      [{ question: { title: "Q", prompt: "P", permissions: { llmModels: ["gpt"] } } }, "model_not_allowed"],
      [{ turnsOnQuestion: 40 }, "turn_limit_reached"],
      [{ tokensToday: 600_000 }, "token_limit_reached"],
    ];
    for (const [over, reason] of cases) {
      const store = new FakeStore(context(over));
      const r = await handleChat(deps(store, provider(okEvents)).d, "u1", request());
      expect(r).toMatchObject({ ok: false, reasons: [reason] });
      expect(store.turns[0]!.turn.role).toBe("blocked");
    }
  });

  it("does not log anything for an unpublished assignment or a student outside the audience", async () => {
    for (const assignment of [
      { status: "draft" as const, window: { availableFrom: NOW - H, dueAt: NOW + H }, permissions: {} },
      { status: "published" as const, window: { availableFrom: NOW - H, dueAt: NOW + H }, permissions: {}, audience: { sections: ["P9"] } },
    ]) {
      const store = new FakeStore(context({ assignment }));
      const r = await handleChat(deps(store, provider(okEvents)).d, "u1", request());
      expect(r).toMatchObject({ ok: false, sessionId: null });
      expect(store.turns).toEqual([]);
      expect(store.sessions).toEqual([]);
    }
  });

  it("logs a blocked attempt when the assignment is closed", async () => {
    const store = new FakeStore(context({ assignment: { status: "published", window: { availableFrom: NOW - 3 * H, dueAt: NOW - 2 * H }, permissions: {} } }));
    const r = await handleChat(deps(store, provider(okEvents)).d, "u1", request());
    expect(r).toMatchObject({ ok: false, reasons: ["closed"] });
    expect(store.turns[0]!.turn.role).toBe("blocked");
  });
});

describe("handleChat: provider failures still produce a complete record", () => {
  it("records a mid-stream provider error with the partial answer", async () => {
    const store = new FakeStore(context());
    const r = await handleChat(
      deps(store, provider([{ type: "delta", text: "partial" }, { type: "error", message: "overloaded" }, { type: "delta", text: "never" }])).d,
      "u1",
      request(),
    );
    expect(r).toMatchObject({ ok: true, text: "partial", streamStatus: "provider_error" });
    expect(store.turns[1]!.turn).toMatchObject({ role: "assistant", text: "partial", streamStatus: "provider_error", providerError: "overloaded" });
  });

  it("records a non-Error thrown by the provider as text", async () => {
    const store = new FakeStore(context());
    await handleChat(
      deps(store, provider(async function* () {
        yield { type: "delta", text: "x" } as ProviderEvent;
        throw "socket closed";
      })).d,
      "u1",
      request(),
    );
    expect(store.turns[1]!.turn).toMatchObject({ streamStatus: "provider_error", providerError: "socket closed" });
  });

  it("keeps the provider's reason when the request fails outright, for staff to see", async () => {
    const store = new FakeStore(context());
    await handleChat(deps(store, provider([{ type: "error", message: "OpenRouter HTTP 402: Insufficient credits" }])).d, "u1", request());
    expect(store.turns[1]!.turn).toMatchObject({ streamStatus: "not_started", providerError: "OpenRouter HTTP 402: Insufficient credits" });
  });

  it("marks an error before any output as not_started", async () => {
    const store = new FakeStore(context());
    const r = await handleChat(
      deps(store, provider(async function* () {
        throw new Error("connection refused");
      })).d,
      "u1",
      request(),
    );
    expect(r).toMatchObject({ ok: true, text: "", streamStatus: "not_started" });
    expect(store.turns[1]!.turn.latencyMs).toBeNull();
  });

  it("marks a thrown error after output as provider_error", async () => {
    const store = new FakeStore(context());
    const r = await handleChat(
      deps(store, provider(async function* () {
        yield { type: "delta", text: "half" } as ProviderEvent;
        throw new Error("socket hang up");
      })).d,
      "u1",
      request(),
    );
    expect(r).toMatchObject({ streamStatus: "provider_error", text: "half" });
  });

  it("marks a student disconnect as interrupted, whether or not the provider throws", async () => {
    const quiet = new AbortController();
    const store1 = new FakeStore(context());
    const r1 = await handleChat(
      deps(store1, provider(async function* () {
        yield { type: "delta", text: "a" } as ProviderEvent;
        quiet.abort();
      }), { signal: quiet.signal }).d,
      "u1",
      request(),
    );
    expect(r1).toMatchObject({ streamStatus: "interrupted" });

    const loud = new AbortController();
    const store2 = new FakeStore(context());
    const r2 = await handleChat(
      deps(store2, provider(async function* () {
        yield { type: "delta", text: "a" } as ProviderEvent;
        loud.abort();
        throw new Error("aborted");
      }), { signal: loud.signal }).d,
      "u1",
      request(),
    );
    expect(r2).toMatchObject({ streamStatus: "interrupted" });
    expect(store2.usage).toHaveLength(1);
  });
});

describe("handleChat: one answer at a time per student", () => {
  it("refuses a second message while one is being answered, and releases the lock afterwards", async () => {
    const store = new FakeStore(context());
    store.locked.add("u1");
    const prov = provider(okEvents);
    const r = await handleChat(deps(store, prov).d, "u1", request());
    expect(r).toMatchObject({ ok: false, reasons: ["busy"] });
    expect(prov.calls).toEqual([]);
    store.locked.clear();
    const ok = await handleChat(deps(store, prov).d, "u1", request());
    expect(ok.ok).toBe(true);
    expect(store.locked.size).toBe(0);
    expect(store.lockCalls.slice(-2)).toEqual(["acquire:u1", "release:u1"]);
  });

  it("releases the lock even when storage fails mid-answer", async () => {
    const store = new FakeStore(context());
    store.recordUsage = async () => {
      throw new Error("firestore down");
    };
    await expect(handleChat(deps(store, provider(okEvents)).d, "u1", request())).rejects.toThrow("firestore down");
    expect(store.locked.size).toBe(0);
  });

  it("does not take the lock for blocked attempts", async () => {
    const store = new FakeStore(context({ question: { title: "Q", prompt: "P", permissions: { llmEnabled: "deny" } } }));
    await handleChat(deps(store, provider(okEvents)).d, "u1", request());
    expect(store.lockCalls).toEqual([]);
  });
});

describe("lockIsFree", () => {
  it("frees a lock after the TTL", async () => {
    const { lockIsFree, CHAT_LOCK_TTL_MS } = await import("../../src/logic/gateway.js");
    expect(lockIsFree(null, 5)).toBe(true);
    expect(lockIsFree(0, CHAT_LOCK_TTL_MS - 1)).toBe(false);
    expect(lockIsFree(0, CHAT_LOCK_TTL_MS)).toBe(true);
  });
});

describe("GATEWAY_MESSAGES", () => {
  it("covers every gateway-specific reason", () => {
    expect(Object.keys(GATEWAY_MESSAGES).sort()).toEqual(["busy", "consent_required", "invalid_session", "not_enrolled", "not_found", "study_paused"]);
  });
});

describe("handleChat: study mode", () => {
  const study = (over: Partial<ChatContext> = {}) =>
    context({
      question: { title: "Lecture 2: Pipelining", prompt: "", permissions: { llmContextQuestion: "deny", llmContextCode: "deny" } },
      material: { title: "Lecture 2: Pipelining", page: 2, pageCount: 4, excerpt: "[Page 2, open on screen]\nThe load-use stall" },
      ...over,
    });

  it("sends the open page's text, records the page on both turns, and leaves the question out", async () => {
    const store = new FakeStore(study());
    const prov = provider(okEvents);
    const r = await handleChat(deps(store, prov).d, "u1", request({ asgId: "_study", qId: "m-lec2", page: 2 }));
    expect(r.ok).toBe(true);
    const system = prov.calls[0]!.messages[0]!.content;
    expect(system).toContain('studying the course material "Lecture 2: Pipelining" (page 2 of 4 is open)');
    expect(system).toContain("<material>\n[Page 2, open on screen]\nThe load-use stall\n</material>");
    expect(system).not.toContain("<question>");
    expect(store.turns.map((t) => t.turn.studyPage)).toEqual([2, 2]);
  });

  it("refuses while a closed-book assessment is open, without logging or calling a model", async () => {
    const store = new FakeStore(study({ studyPausedBy: "Quiz 1" }));
    const prov = provider(okEvents);
    const r = await handleChat(deps(store, prov).d, "u1", request({ asgId: "_study", qId: "m-lec2", page: 1 }));
    expect(r).toEqual({ ok: false, reasons: ["study_paused"], sessionId: null });
    expect(prov.calls).toEqual([]);
    expect(store.turns).toEqual([]);
    expect(GATEWAY_MESSAGES.study_paused).toMatch(/paused while a closed-book assessment is open/);
  });

  it("leaves question chats without a page", async () => {
    const store = new FakeStore(context());
    await handleChat(deps(store, provider(okEvents)).d, "u1", request());
    expect(store.turns[0]!.turn).not.toHaveProperty("studyPage");
  });
});
