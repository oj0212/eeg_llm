/**
 * Incremental parser for OpenRouter's OpenAI-compatible SSE stream.
 * Network chunks can split lines anywhere, so input is buffered until a
 * full line arrives.
 */
export type ProviderEvent =
  | { type: "delta"; text: string }
  | { type: "usage"; promptTokens: number; completionTokens: number }
  | { type: "model"; id: string }
  | { type: "error"; message: string }
  | { type: "done" };

interface StreamPayload {
  model?: unknown;
  choices?: { delta?: { content?: unknown } }[];
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } | null;
  error?: { message?: unknown };
}

export class SseParser {
  private buffer = "";
  private sawModel = false;

  feed(chunk: string): ProviderEvent[] {
    this.buffer += chunk;
    const events: ProviderEvent[] = [];
    let newline: number;
    while ((newline = this.buffer.indexOf("\n")) !== -1) {
      const line = this.buffer.slice(0, newline).replace(/\r$/, "");
      this.buffer = this.buffer.slice(newline + 1);
      events.push(...this.parseLine(line));
    }
    return events;
  }

  /** Call when the stream ends, to flush a final line without a newline. */
  end(): ProviderEvent[] {
    const rest = this.buffer;
    this.buffer = "";
    return rest.trim() === "" ? [] : this.parseLine(rest.replace(/\r$/, ""));
  }

  private parseLine(line: string): ProviderEvent[] {
    if (!line.startsWith("data:")) return []; // blank lines, comments (": OPENROUTER PROCESSING"), event: lines
    const data = line.slice(5).trim();
    if (data === "[DONE]") return [{ type: "done" }];
    let payload: StreamPayload;
    try {
      payload = JSON.parse(data) as StreamPayload;
    } catch {
      return [{ type: "error", message: "malformed stream data" }];
    }
    const events: ProviderEvent[] = [];
    if (payload.error) {
      events.push({ type: "error", message: typeof payload.error.message === "string" ? payload.error.message : "provider error" });
      return events;
    }
    if (!this.sawModel && typeof payload.model === "string") {
      this.sawModel = true;
      events.push({ type: "model", id: payload.model });
    }
    const content = payload.choices?.[0]?.delta?.content;
    if (typeof content === "string" && content !== "") events.push({ type: "delta", text: content });
    const usage = payload.usage;
    if (usage && typeof usage.prompt_tokens === "number" && typeof usage.completion_tokens === "number") {
      events.push({ type: "usage", promptTokens: usage.prompt_tokens, completionTokens: usage.completion_tokens });
    }
    return events;
  }
}
