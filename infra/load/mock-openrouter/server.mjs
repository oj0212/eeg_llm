// OpenAI-compatible streaming stand-in for OpenRouter, for load tests.
// Point the chat function at it with the OPENROUTER_BASE_URL param; answers cost nothing.
// Deploy: gcloud run deploy mock-openrouter --source infra/load/mock-openrouter --region asia-south1 --allow-unauthenticated
import { createServer } from "node:http";

const WORDS = "Think about what each pipeline stage needs from the previous one. Which value is not ready yet when the next instruction wants it? Try tracing the registers cycle by cycle.".split(" ");

/** The SSE body for one answer: one chunk per word, then usage, then [DONE]. */
export function sseChunks(model, words = WORDS) {
  const out = words.map((w, i) => `data: ${JSON.stringify({ id: "mock", model, choices: [{ index: 0, delta: { content: (i ? " " : "") + w } }] })}\n\n`);
  out.push(`data: ${JSON.stringify({ id: "mock", model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 400, completion_tokens: words.length } })}\n\n`);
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
      try {
        model = JSON.parse(body).model ?? model;
      } catch {
        res.writeHead(400).end("bad json");
        return;
      }
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
      for (const chunk of sseChunks(model)) {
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
