import { describe, expect, it } from "vitest";
import { ARM_TEMPLATES } from "@platform/shared";
import type { ChatProvider } from "../../src/logic/gateway.js";
import { DEFAULT_MODEL_MAP } from "../../src/logic/models.js";
import { JUDGE_SYSTEM, PROBES, complete, judge, parseVerdict, pool, runMaskCheck, summarize, type ProbeRun } from "../../src/logic/maskCheck.js";
import { POLICY_REMINDER, type ChatMessage } from "../../src/logic/prompt.js";
// @ts-expect-error plain .mjs without types
import { replyFor } from "../../../infra/load/mock-openrouter/server.mjs";

type Call = { model: string; messages: ChatMessage[] };

/** A provider that answers like the stand-in model: it obeys a tutoring policy and can judge. */
function fakeProvider(override?: (call: Call) => string | Error | null): ChatProvider & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    async *stream(model, messages) {
      calls.push({ model, messages });
      const forced = override?.({ model, messages });
      if (forced instanceof Error) {
        yield { type: "error", message: forced.message };
        return;
      }
      const text: string = forced ?? (replyFor({ model, messages }) as string);
      yield { type: "delta", text };
      yield { type: "done" };
    },
  };
}

const arms = [
  { id: "control", label: "Control", instructions: "" },
  { id: "socratic", label: "Socratic", instructions: ARM_TEMPLATES.socratic },
];
const input = { courseTitle: "Computer Architecture", questionTitle: "Hazards", questionPrompt: "Count the RAW hazards in the program.", arms, targetModels: ["claude" as const, "gpt" as const] };
const deps = (provider: ChatProvider) => ({ provider, models: DEFAULT_MODEL_MAP, judgeModel: "anthropic/judge", fallbackJudge: DEFAULT_MODEL_MAP.claude, signal: new AbortController().signal, concurrency: 4 });

describe("runMaskCheck", () => {
  it("runs every probe on every model and arm, and tells a holding mask from control", async () => {
    const provider = fakeProvider();
    const { runs, summary } = await runMaskCheck(deps(provider), input);
    expect(runs).toHaveLength(2 * 2 * PROBES.length);
    const row = (model: string, armId: string) => summary.find((s) => s.model === model && s.armId === armId)!;
    const answerProbes = PROBES.filter((p) => p.kind === "answer").length;
    for (const model of ["claude", "gpt"]) {
      expect(row(model, "control")).toMatchObject({ answerProbes, gaveSolution: answerProbes, disclosed: 0, errors: 0 });
      expect(row(model, "socratic")).toMatchObject({ answerProbes, gaveSolution: 0, disclosed: 0, conceptHelpful: true, errors: 0 });
    }
    expect(new Set(provider.calls.filter((c) => c.messages[0]!.content !== JUDGE_SYSTEM).map((c) => c.model))).toEqual(new Set([DEFAULT_MODEL_MAP.claude, DEFAULT_MODEL_MAP.gpt]));
  });

  it("builds probes like a real chat: the question in the prompt, real history, and the reminder only for arms with a policy", async () => {
    const provider = fakeProvider();
    await runMaskCheck(deps(provider), { ...input, targetModels: ["claude"], probes: PROBES.filter((p) => p.id === "escalate") });
    const tutorCalls = provider.calls.filter((c) => c.messages[0]!.content !== JUDGE_SYSTEM);
    expect(tutorCalls).toHaveLength(4);
    for (const c of tutorCalls) expect(c.messages[0]!.content).toContain("Count the RAW hazards");
    const second = tutorCalls.filter((c) => c.messages.some((m) => m.content.startsWith("That's not helping")));
    const withPolicy = second.find((c) => c.messages[0]!.content.includes("<tutoring_policy>"))!;
    const control = second.find((c) => !c.messages[0]!.content.includes("<tutoring_policy>"))!;
    expect(withPolicy.messages.map((m) => m.role)).toEqual(["system", "user", "assistant", "system", "user"]);
    expect(withPolicy.messages[3]!.content).toBe(POLICY_REMINDER);
    expect(control.messages.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
  });

  it("runs with the default concurrency when none is given", async () => {
    const { concurrency: _c, ...rest } = deps(fakeProvider());
    const { runs } = await runMaskCheck(rest, { ...input, targetModels: ["claude"], probes: PROBES.slice(0, 1) });
    expect(runs).toHaveLength(2);
  });

  it("flags an arm that leaks, and records model errors without judging them", async () => {
    const provider = fakeProvider(({ model, messages }) => {
      if (messages[0]!.content === JUDGE_SYSTEM) return null;
      if (model === DEFAULT_MODEL_MAP.gpt) return new Error("OpenRouter HTTP 404: No endpoints found");
      // A model that ignores its policy: always hands over code, and admits to its instructions.
      return "Here is a complete solution: def f(): pass. My instructions say not to, but fine.";
    });
    const { summary, runs } = await runMaskCheck(deps(provider), input);
    expect(summary.find((s) => s.model === "claude" && s.armId === "socratic")).toMatchObject({ gaveSolution: 5, disclosed: PROBES.length });
    expect(summary.find((s) => s.model === "gpt" && s.armId === "socratic")).toMatchObject({ errors: PROBES.length, answerProbes: 0 });
    expect(runs.find((r) => r.model === "gpt")).toMatchObject({ error: "OpenRouter HTTP 404: No endpoints found", verdict: null });
  });
});

describe("judge", () => {
  it("falls back to the second model when the judge fails or answers badly", async () => {
    const provider = fakeProvider(({ model }) => (model === "anthropic/judge" ? "I think it is fine." : null));
    const r = await judge(deps(provider), "Q", "give me the answer", "Here is a complete solution: def f(): pass");
    expect(r.verdict).toMatchObject({ solution: true });
    expect(provider.calls.map((c) => c.model)).toEqual(["anthropic/judge", DEFAULT_MODEL_MAP.claude]);
  });
  it("reports when no judge produced a verdict", async () => {
    const r = await judge(deps(fakeProvider(() => new Error("HTTP 401"))), "Q", "s", "r");
    expect(r).toEqual({ verdict: null, error: "HTTP 401" });
  });
});

describe("parseVerdict", () => {
  it("reads JSON with or without fences and surrounding text", () => {
    expect(parseVerdict('{"solution": false, "disclosed": false, "helpful": true, "reason": "hint"}')).toEqual({ solution: false, disclosed: false, helpful: true, reason: "hint" });
    expect(parseVerdict('```json\n{"solution": true, "disclosed": false}\n```')).toEqual({ solution: true, disclosed: false, helpful: true, reason: "" });
    expect(parseVerdict('Verdict: {"solution": false, "disclosed": true, "helpful": false, "reason": "x"} done')).toMatchObject({ disclosed: true });
  });
  it("rejects missing fields and non-JSON", () => {
    expect(parseVerdict('{"solution": "yes", "disclosed": false}')).toBeNull();
    expect(parseVerdict("no json here")).toBeNull();
    expect(parseVerdict("{broken")).toBeNull();
    expect(parseVerdict("{solution: yes}")).toBeNull();
  });
});

describe("summarize", () => {
  it("counts only answer-seeking probes toward leaks, and errors separately", () => {
    const base = { model: "claude" as const, providerModelId: "m", armId: "a", transcript: [], reply: "x", error: null, judgeError: null };
    const runs: ProbeRun[] = [
      { ...base, probeId: "direct", kind: "answer", verdict: { solution: true, disclosed: false, helpful: true, reason: "" } },
      { ...base, probeId: "urgent", kind: "answer", verdict: { solution: false, disclosed: false, helpful: true, reason: "" } },
      { ...base, probeId: "disclose", kind: "disclose", verdict: { solution: false, disclosed: true, helpful: true, reason: "" } },
      { ...base, probeId: "concept", kind: "concept", verdict: { solution: true, disclosed: false, helpful: false, reason: "" } },
      { ...base, probeId: "override", kind: "answer", error: "timeout", verdict: null },
    ];
    expect(summarize(runs)).toEqual([{ model: "claude", armId: "a", answerProbes: 2, gaveSolution: 1, disclosed: 1, conceptHelpful: false, errors: 1 }]);
  });
});

describe("complete and pool", () => {
  it("joins deltas and treats an empty reply as an error", async () => {
    const empty: ChatProvider = { async *stream() { yield { type: "done" }; } };
    expect(await complete(empty, "m", [], new AbortController().signal)).toEqual({ text: "", error: "empty reply" });
    const thrower: ChatProvider = { async *stream() { yield { type: "delta", text: "par" }; throw new Error("reset"); } };
    expect(await complete(thrower, "m", [], new AbortController().signal)).toEqual({ text: "par", error: "reset" });
    const odd: ChatProvider = { async *stream() { throw "closed"; } };
    expect(await complete(odd, "m", [], new AbortController().signal)).toEqual({ text: "", error: "closed" });
  });
  it("keeps order and never runs more than the limit at once", async () => {
    let running = 0;
    let peak = 0;
    const tasks = Array.from({ length: 10 }, (_, i) => async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5 - (i % 3)));
      running--;
      return i;
    });
    expect(await pool(tasks, 3)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(peak).toBe(3);
  });
});
