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

/** Older models that never think: sending them a reasoning field is pointless. */
const NON_THINKING = /^(openai\/gpt-4o|openai\/gpt-4\.1|anthropic\/claude-3|anthropic\/claude-haiku-4\.5)/;

/**
 * Current models think before answering, bill those hidden tokens as output, and count them
 * against max_tokens, so unbounded thinking makes tutoring answers slow, costly and sometimes
 * cut off. We ask for low effort (or a token cap for Gemini 2.5, which takes a budget) and
 * exclude the thinking text from the stream, so students only ever see the answer.
 * A budget of 0 turns thinking off where the model allows it.
 */
export function reasoningFor(model: string, budget: number = DEFAULT_THINKING_BUDGET): Record<string, unknown> | undefined {
  if (NON_THINKING.test(model)) return undefined;
  if (/^google\/gemini-2\.5/.test(model)) return budget <= 0 ? { effort: "none" } : { max_tokens: budget, exclude: true };
  return budget <= 0 ? { effort: "none", exclude: true } : { effort: "low", exclude: true };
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
        yield { type: "error", message: await describeHttpError(res) };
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

/**
 * Turns a failed response into a message staff can act on, e.g.
 * "OpenRouter HTTP 404: No endpoints found for openai/gpt-4o-mini" or "HTTP 402: Insufficient credits".
 */
export async function describeHttpError(res: Response): Promise<string> {
  let detail = "";
  try {
    const text = (await res.text()).slice(0, 2000);
    try {
      const body = JSON.parse(text) as { error?: { message?: unknown } };
      detail = typeof body.error?.message === "string" ? body.error.message : text;
    } catch {
      detail = text;
    }
  } catch {
    // no body
  }
  detail = detail.replace(/\s+/g, " ").trim().slice(0, 300);
  return `OpenRouter HTTP ${res.status}${detail ? `: ${detail}` : ""}`;
}
