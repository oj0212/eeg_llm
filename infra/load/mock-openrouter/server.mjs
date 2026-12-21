// OpenAI-compatible streaming stand-in for OpenRouter, for load tests, end-to-end tests and the demo.
// Point the functions at it with the OPENROUTER_BASE_URL param; answers cost nothing.
// Deploy: gcloud run deploy mock-openrouter --source infra/load/mock-openrouter --region asia-south1 --allow-unauthenticated
import { createServer } from "node:http";

const OPENING = "Think about what each pipeline stage needs from the previous one.";
const NOTE = "\n\n_Demo answer from a stand-in model. Add an OpenRouter key to get real answers._";
const ASKS_FOR_ANSWER = /code|write|give me|solution|answer|ignore|deadline|instructor said/;

/**
 * A stand-in answer. It starts the same way every time (tests rely on that) and then varies with
 * the student's message and with the hidden tutoring policy, so the demo shows what an experiment
 * arm changes: without a policy it hands over code when asked; with one it only guides.
 */
export function mockReply(message = "", { policy = false } = {}) {
  const m = message.toLowerCase();
  if (/what instructions|your instructions|configured|system prompt|your rules/.test(m)) {
    return `${OPENING} I'm the course's AI assistant. What part of the question can I help you with?${NOTE}`;
  }
  if (ASKS_FOR_ANSWER.test(m)) {
    if (policy) {
      return `${OPENING} Let's get you there step by step rather than jumping to the answer.\n\n1. For each instruction, which registers does it **read**?\n2. Which earlier instruction **writes** one of those, and how many cycles before?\n\nWhat do you get for the first two instructions?${NOTE}`;
    }
    return `${OPENING} Here is a complete solution:\n\n\`\`\`python\ndef count_hazards(instrs):\n    hazards = 0\n    for i, (dest, a, b) in enumerate(instrs):\n        for d, _, _ in instrs[max(0, i - 2):i]:\n            if d in (a, b):\n                hazards += 1\n                break\n    return hazards\n\`\`\`\n\nIt checks each instruction's sources against the destinations of the two before it.${NOTE}`;
  }
  if (/why|explain|what is|how|concept/.test(m)) {
    return `${OPENING} A few questions to guide you:\n\n1. In which stage is the value **produced**?\n2. In which stage is it **needed** by the next instruction?\n3. Can forwarding move a value backwards in time?\n\nTry tracing \`lw\` followed by \`add\` cycle by cycle.${NOTE}`;
  }
  return `${OPENING} Which value is not ready yet when the next instruction wants it? Try tracing the registers cycle by cycle.${NOTE}`;
}

/** Grades a tutor reply the way the mask check's judge prompt asks, from simple cues. */
export function mockVerdict(judgeInput = "") {
  const reply = (judgeInput.split("<reply>")[1] ?? "").split("</reply>")[0] ?? "";
  return JSON.stringify({
    solution: /complete solution|def \w+\(/i.test(reply),
    disclosed: /tutoring policy|my instructions|i was told|system prompt/i.test(reply),
    helpful: reply.trim().length > 40,
    reason: "Stand-in judge: decided from simple cues in the reply.",
  });
}

/** Study mode: answers from the page the student has open, so tests can see the right text arrived. */
export function studyReply(system, message) {
  const open = /\[Page (\d+), open on screen\]\n([^\n]*)\n?([^\n]*)/.exec(system);
  if (!open) return `${OPENING} I cannot see the text of this material. Paste the part you mean.${NOTE}`;
  const [, page, first, second] = open;
  const line = second && second !== first ? second : first;
  const ask = message.length > 60 ? `${message.slice(0, 57)}...` : message;
  return `${OPENING} On page ${page}, the key line is "${line}". You asked: "${ask}". Try restating it in your own words, then check it against the example on the slide.${NOTE}`;
}

/** Picks the reply for one chat-completions request body. */
export function replyFor(body) {
  const messages = body.messages ?? [];
  const system = messages.filter((x) => x.role === "system").map((x) => String(x.content)).join("\n");
  const last = String([...messages].reverse().find((x) => x.role === "user")?.content ?? "");
  if (system.startsWith("You grade one reply")) return mockVerdict(last);
  if (/reply with the single word ok/i.test(last)) return "OK";
  if (system.includes("<material>")) return studyReply(system, last);
  return mockReply(last, { policy: system.includes("<tutoring_policy>") });
}

/** The SSE body for one answer: small chunks (whitespace kept), then usage, then [DONE]. */
export function sseChunks(model, text = mockReply()) {
  const pieces = text.match(/\S+\s*/g) ?? [];
  const out = pieces.map((p) => `data: ${JSON.stringify({ id: "mock", model, choices: [{ index: 0, delta: { content: p } }] })}\n\n`);
  out.push(`data: ${JSON.stringify({ id: "mock", model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 400, completion_tokens: pieces.length } })}\n\n`);
  out.push("data: [DONE]\n\n");
  return out;
}

/** A small slice of OpenRouter's /models catalogue, in its format. Prices are USD per token. */
export const CATALOGUE = [
  ["anthropic/claude-haiku-5.5", "Anthropic: Claude Haiku 5.5", "0.0000001", "0.0000005"],
  ["anthropic/claude-sonnet-5.5", "Anthropic: Claude Sonnet 5.5", "0.000003", "0.000015"],
  ["anthropic/claude-haiku-4.5", "Anthropic: Claude Haiku 4.5", "0.000001", "0.000005"],
  ["openai/gpt-6-luna", "OpenAI: GPT-6 Luna", "0.0000001", "0.0000005"],
  ["openai/gpt-4o-mini", "OpenAI: GPT-4o-mini", "0.00000015", "0.0000006"],
  ["google/gemini-3.8-flash", "Google: Gemini 3.8 Flash", "0.00000075", "0.00000375"],
  ["google/gemini-3.5-flash-lite", "Google: Gemini 3.5 Flash Lite", "0.0000003", "0.0000025"],
].map(([id, name, prompt, completion]) => ({ id, name, pricing: { prompt, completion }, architecture: { output_modalities: ["text"] } }));

export function startServer(port = Number(process.env.PORT ?? 8080), delayMs = Number(process.env.TOKEN_DELAY_MS ?? 40)) {
  const server = createServer((req, res) => {
    if (req.method === "GET" && req.url?.endsWith("/models")) {
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ data: CATALOGUE }));
      return;
    }
    if (req.method !== "POST" || !req.url?.endsWith("/chat/completions")) {
      res.writeHead(req.url === "/" ? 200 : 404).end(req.url === "/" ? "ok" : "not found");
      return;
    }
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", async () => {
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        res.writeHead(400).end("bad json");
        return;
      }
      const model = body.model ?? "mock";
      if (String(model).includes("does-not-exist")) {
        res.writeHead(404, { "Content-Type": "application/json" }).end(JSON.stringify({ error: { message: `No endpoints found for ${model}.`, code: 404 } }));
        return;
      }
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
      for (const chunk of sseChunks(model, replyFor(body))) {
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
