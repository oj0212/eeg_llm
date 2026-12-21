import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseInput } from "../../src/lib/callable.js";
import { ChatRequest } from "../../src/logic/gateway.js";

describe("parseInput", () => {
  it("accepts a new chat as the client SDK sends it (undefined fields arrive as null)", () => {
    const sent = { courseId: "ca", asgId: "a1", qId: "q1", model: "claude", message: "hi", sessionId: null, code: null, clientSessionId: "browser-123" };
    const r = parseInput(ChatRequest, sent);
    expect(r.sessionId).toBeUndefined();
    expect(r.code).toBeUndefined();
  });

  it("keeps nulls that the schema accepts", () => {
    const s = z.object({ maxSubmissions: z.number().nullable(), note: z.string().optional() });
    expect(parseInput(s, { maxSubmissions: null, note: null })).toEqual({ maxSubmissions: null });
    expect(parseInput(s, { maxSubmissions: null })).toEqual({ maxSubmissions: null });
  });

  it("reports the original problem when neither reading parses", () => {
    const s = z.object({ n: z.number() });
    expect(() => parseInput(s, { n: "x" })).toThrow(/n: Expected number/);
  });
});

describe("parseInput with nested and array values", () => {
  it("drops null object fields at any depth but leaves array entries alone", () => {
    const s = z.object({ a: z.object({ b: z.string().optional(), c: z.number() }), list: z.array(z.number().nullable()) });
    expect(parseInput(s, { a: { b: null, c: 1 }, list: [null, 2] })).toEqual({ a: { c: 1 }, list: [null, 2] });
    expect(() => parseInput(z.object({ list: z.array(z.number()) }), { list: [null] })).toThrow(/list.0/);
  });
});
