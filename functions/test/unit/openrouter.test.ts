import { describe, expect, it, vi } from "vitest";
import { openRouterProvider } from "../../src/logic/openrouter.js";
import type { ProviderEvent } from "../../src/logic/sse.js";

function streamOf(parts: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      for (const p of parts) c.enqueue(enc.encode(p));
      c.close();
    },
  });
}

async function collect(it: AsyncIterable<ProviderEvent>) {
  const out: ProviderEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

const data = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;

describe("openRouterProvider", () => {
  it("posts a streaming request and yields parsed events until done", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        streamOf([data({ model: "m/x", choices: [{ delta: { content: "Hi" } }] }), "data: [DONE]\n\n", data({ choices: [{ delta: { content: "after done" } }] })]),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const p = openRouterProvider({ apiKey: "k", baseUrl: "https://example.test/v1/", fetchImpl: fake });
    const events = await collect(p.stream("m/x", [{ role: "user", content: "hello" }], new AbortController().signal));
    expect(events).toEqual([{ type: "model", id: "m/x" }, { type: "delta", text: "Hi" }, { type: "done" }]);
    expect(calls[0]!.url).toBe("https://example.test/v1/chat/completions");
    const body = JSON.parse(calls[0]!.init.body as string);
    expect(body).toMatchObject({ model: "m/x", stream: true, usage: { include: true }, max_tokens: 4096 });
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer k");
  });

  it("stops at a provider error", async () => {
    const fake = (async () => new Response(streamOf([data({ error: { message: "rate limited" } }), data({ choices: [{ delta: { content: "x" } }] })]))) as unknown as typeof fetch;
    const events = await collect(openRouterProvider({ apiKey: "k", fetchImpl: fake, maxTokens: 10 }).stream("m", [], new AbortController().signal));
    expect(events).toEqual([{ type: "error", message: "rate limited" }]);
  });

  it("flushes a final line without a newline", async () => {
    const fake = (async () => new Response(streamOf([data({ choices: [{ delta: { content: "a" } }] }), "data: [DONE]"]))) as unknown as typeof fetch;
    const events = await collect(openRouterProvider({ apiKey: "k", fetchImpl: fake }).stream("m", [], new AbortController().signal));
    expect(events).toEqual([{ type: "delta", text: "a" }, { type: "done" }]);
  });

  it("reports HTTP errors and missing bodies as provider errors", async () => {
    const http = (async () => new Response("nope", { status: 402 })) as unknown as typeof fetch;
    expect(await collect(openRouterProvider({ apiKey: "k", fetchImpl: http }).stream("m", [], new AbortController().signal))).toEqual([
      { type: "error", message: "OpenRouter HTTP 402" },
    ]);
    const empty = (async () => new Response(null, { status: 200 })) as unknown as typeof fetch;
    expect(await collect(openRouterProvider({ apiKey: "k", fetchImpl: empty }).stream("m", [], new AbortController().signal))).toEqual([
      { type: "error", message: "OpenRouter HTTP 200" },
    ]);
  });

  it("uses the global fetch and a custom app URL when given", async () => {
    const spy = vi.fn(async (_url: string, _init: RequestInit) => new Response(streamOf(["data: [DONE]\n"])));
    vi.stubGlobal("fetch", spy);
    try {
      await collect(openRouterProvider({ apiKey: "k", appUrl: "https://lab.example" }).stream("m", [], new AbortController().signal));
      const init = spy.mock.calls[0]![1];
      expect((init.headers as Record<string, string>)["HTTP-Referer"]).toBe("https://lab.example");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("reasoningFor", () => {
  it("caps Gemini 2.5 thinking and leaves other models alone", async () => {
    const { reasoningFor, DEFAULT_THINKING_BUDGET } = await import("../../src/logic/openrouter.js");
    expect(reasoningFor("google/gemini-2.5-flash")).toEqual({ max_tokens: DEFAULT_THINKING_BUDGET });
    expect(reasoningFor("google/gemini-2.5-flash", 0)).toEqual({ effort: "none" });
    expect(reasoningFor("anthropic/claude-haiku-4.5")).toBeUndefined();
    expect(reasoningFor("openai/gpt-4o-mini")).toBeUndefined();
  });

  it("sends the cap in the request body for Gemini only", async () => {
    const { openRouterProvider } = await import("../../src/logic/openrouter.js");
    const bodies: Record<string, unknown>[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(init.body as string));
      return new Response("data: [DONE]\n\n", { status: 200 });
    }) as unknown as typeof fetch;
    const p = openRouterProvider({ apiKey: "k", fetchImpl, thinkingBudget: 512 });
    for await (const _ of p.stream("google/gemini-2.5-flash", [{ role: "user", content: "hi" }], new AbortController().signal)) void _;
    for await (const _ of p.stream("openai/gpt-4o-mini", [{ role: "user", content: "hi" }], new AbortController().signal)) void _;
    expect(bodies[0]).toMatchObject({ reasoning: { max_tokens: 512 } });
    expect(bodies[1]).not.toHaveProperty("reasoning");
  });
});
