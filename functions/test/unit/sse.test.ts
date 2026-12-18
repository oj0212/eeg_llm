import { describe, expect, it } from "vitest";
import { SseParser } from "../../src/logic/sse.js";

const chunk = (obj: unknown) => `data: ${JSON.stringify(obj)}\n\n`;

describe("SseParser", () => {
  it("parses deltas, the model once, usage and done", () => {
    const p = new SseParser();
    const events = p.feed(
      ": OPENROUTER PROCESSING\n\n" +
        chunk({ model: "anthropic/claude-haiku-4.5", choices: [{ delta: { role: "assistant", content: "Hel" } }] }) +
        chunk({ model: "anthropic/claude-haiku-4.5", choices: [{ delta: { content: "lo" } }] }) +
        chunk({ choices: [{ delta: {} , finish_reason: "stop" }], usage: { prompt_tokens: 12, completion_tokens: 2 } }) +
        "data: [DONE]\n\n",
    );
    expect(events).toEqual([
      { type: "model", id: "anthropic/claude-haiku-4.5" },
      { type: "delta", text: "Hel" },
      { type: "delta", text: "lo" },
      { type: "usage", promptTokens: 12, completionTokens: 2 },
      { type: "done" },
    ]);
  });
  it("handles lines split across network chunks and CRLF", () => {
    const p = new SseParser();
    const full = chunk({ choices: [{ delta: { content: "split" } }] }).replace(/\n/g, "\r\n");
    const a = p.feed(full.slice(0, 15));
    const b = p.feed(full.slice(15));
    expect([...a, ...b]).toEqual([{ type: "delta", text: "split" }]);
  });
  it("flushes a final line with no trailing newline", () => {
    const p = new SseParser();
    expect(p.feed("data: [DONE]")).toEqual([]);
    expect(p.end()).toEqual([{ type: "done" }]);
    expect(p.end()).toEqual([]);
  });
  it("reports provider errors and malformed data", () => {
    const p = new SseParser();
    expect(p.feed(chunk({ error: { message: "Rate limited", code: 429 } }))).toEqual([{ type: "error", message: "Rate limited" }]);
    expect(p.feed(chunk({ error: {} }))).toEqual([{ type: "error", message: "provider error" }]);
    expect(p.feed("data: {oops\n")).toEqual([{ type: "error", message: "malformed stream data" }]);
  });
  it("ignores empty deltas, non-string content, partial usage and other fields", () => {
    const p = new SseParser();
    expect(
      p.feed(
        chunk({ choices: [{ delta: { content: "" } }] }) +
          chunk({ choices: [{ delta: { content: 5 } }] }) +
          chunk({ choices: [], usage: { prompt_tokens: 3 } }) +
          chunk({ usage: null }) +
          chunk({ model: 7 }) +
          "event: ping\n",
      ),
    ).toEqual([]);
  });
});
