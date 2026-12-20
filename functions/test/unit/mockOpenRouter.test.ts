/** The load-test mock must speak the same protocol our client parses, or a load test proves nothing. */
import { describe, expect, it } from "vitest";
import { openRouterProvider } from "../../src/logic/openrouter.js";
// @ts-expect-error plain .mjs without types
import { sseChunks, startServer } from "../../../infra/load/mock-openrouter/server.mjs";

describe("mock OpenRouter server", () => {
  it("streams an answer our client parses, with usage", async () => {
    const server = await startServer(0, 0);
    const port = (server.address() as { port: number }).port;
    try {
      const provider = openRouterProvider({ apiKey: "x", baseUrl: `http://127.0.0.1:${port}/api/v1` });
      const events = [];
      for await (const e of provider.stream("anthropic/claude-haiku-4.5", [{ role: "user", content: "hi" }], new AbortController().signal)) events.push(e);
      const text = events.filter((e) => e.type === "delta").map((e) => (e as { text: string }).text).join("");
      expect(text).toMatch(/^Think about what each pipeline stage/);
      expect(events.at(-1)).toMatchObject({ type: "done" });
      expect(JSON.stringify(events)).toContain("400");
      expect((sseChunks("m") as string[]).at(-1)).toBe("data: [DONE]\n\n");
    } finally {
      server.close();
    }
  });
});
