// OpenAI-compatible streaming stand-in for OpenRouter, for load tests.
// Point the chat function at it with the OPENROUTER_BASE_URL param; answers cost nothing.
// Deploy: gcloud run deploy mock-openrouter --source infra/load/mock-openrouter --region asia-south1 --allow-unauthenticated
import { createServer } from "node:http";

const OPENING = "Think about what each pipeline stage needs from the previous one.";

/**
 * A tutor-style stand-in answer. It starts the same way every time (tests rely on that) and then
 * varies with the student's message, so a demo without an API key still feels like a conversation.
 */
export function mockReply(message = "") {
  const m = message.toLowerCase();
  const note = "\n\n_Demo answer from a stand-in model. Add an OpenRouter key to get real answers._";
  if (/code|write|give me|solution/.test(m)) {
    return `${OPENING} I won't write the whole solution, but here is a shape to start from:\n\n\`\`\`python\nfor i, (dest, a, b) in enumerate(instrs):\n    earlier = instrs[max(0, i - 2):i]\n    # does a or b match a dest in earlier?\n\`\`\`\n\nWhat should happen when **both** sources match?${note}`;
  }
  if (/why|explain|what is|how/.test(m)) {
    return `${OPENING} A few questions to guide you:\n\n1. In which stage is the value **produced**?\n2. In which stage is it **needed** by the next instruction?\n3. Can forwarding move a value backwards in time?\n\nTry tracing \`lw\` followed by \`add\` cycle by cycle.${note}`;
  }
  return `${OPENING} Which value is not ready yet when the next instruction wants it? Try tracing the registers cycle by cycle.${note}`;
}

/** The SSE body for one answer: small chunks (whitespace kept), then usage, then [DONE]. */
export function sseChunks(model, text = mockReply()) {
  const pieces = text.match(/\S+\s*/g) ?? [];
  const out = pieces.map((p, i) => `data: ${JSON.stringify({ id: "mock", model, choices: [{ index: 0, delta: { content: i === 0 ? p : p } }] })}\n\n`);
  out.push(`data: ${JSON.stringify({ id: "mock", model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 400, completion_tokens: pieces.length } })}\n\n`);
  out.push("data: [DONE]\n\n");
  return out;
}

export function startServer(port = Number(process.env.PORT ?? 8080), delayMs = Number(process.env.TOKEN_DELAY_MS ?? 40)) {
  const server = createServer((req, res) => {
    if (req.method !== "POST" || !req.url?.endsWith("/chat/completions")) {
      res.writeHead(req.url === "/" ? 200 : 404).end(req.url === "/" ? "ok" : "not found");
      return;
    }
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      let model = "mock";
      let last = "";
      try {
        const parsed = JSON.parse(body);
        model = parsed.model ?? model;
        last = [...(parsed.messages ?? [])].reverse().find((x) => x.role === "user")?.content ?? "";
      } catch {
        res.writeHead(400).end("bad json");
        return;
      }
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
      for (const chunk of sseChunks(model, mockReply(String(last)))) {
        res.write(chunk);
        if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
      }
      res.end();
    });
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startServer().then((s) => console.log(`mock-openrouter listening on ${s.address().port}`));
}
