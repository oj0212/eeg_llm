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
