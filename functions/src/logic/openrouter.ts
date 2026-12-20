/** OpenRouter chat-completions client (OpenAI-compatible, streamed). fetch is injected for tests. */
import type { ChatProvider } from "./gateway.js";
import type { ChatMessage } from "./prompt.js";
import { SseParser, type ProviderEvent } from "./sse.js";

export interface OpenRouterOptions {
  apiKey: string;
  baseUrl?: string;
  appUrl?: string;
  fetchImpl?: typeof fetch;
  maxTokens?: number;
  /** Cap on hidden "thinking" tokens for models that think by default (Gemini 2.5). 0 turns thinking off. */
  thinkingBudget?: number;
}

/** Default thinking cap: enough for a short reasoning step, and it can never eat the whole answer budget. */
export const DEFAULT_THINKING_BUDGET = 1024;

/**
 * Gemini 2.5 thinks by default and bills those tokens as output, and they count against max_tokens,
 * so an unbounded budget makes answers slower, costlier and sometimes cut off. Other models used
 * here do not think unless asked, so they get no reasoning field.
 */
export function reasoningFor(model: string, budget: number = DEFAULT_THINKING_BUDGET): Record<string, unknown> | undefined {
  if (!/^google\/gemini-2\.5/.test(model)) return undefined;
  return budget <= 0 ? { effort: "none" } : { max_tokens: budget };
}

export function openRouterProvider(opts: OpenRouterOptions): ChatProvider {
  const baseUrl = (opts.baseUrl ?? "https://openrouter.ai/api/v1").replace(/\/$/, "");
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    async *stream(model: string, messages: ChatMessage[], signal: AbortSignal): AsyncIterable<ProviderEvent> {
      const res = await doFetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opts.apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": opts.appUrl ?? "https://cndl-course-platform.web.app",
          "X-Title": "CNDL Course Platform",
        },
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          usage: { include: true },
          max_tokens: opts.maxTokens ?? 4096,
          ...(reasoningFor(model, opts.thinkingBudget) ? { reasoning: reasoningFor(model, opts.thinkingBudget) } : {}),
        }),
        signal,
      });
      if (!res.ok || !res.body) {
        yield { type: "error", message: `OpenRouter HTTP ${res.status}` };
        return;
      }
      const parser = new SseParser();
      const decoder = new TextDecoder();
      const reader = res.body.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          for (const event of parser.feed(decoder.decode(value, { stream: true }))) {
            yield event;
            if (event.type === "done" || event.type === "error") return;
          }
        }
        for (const event of parser.end()) yield event;
      } finally {
        reader.releaseLock();
      }
    },
  };
}
