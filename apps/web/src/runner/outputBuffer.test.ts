import { describe, expect, it } from "vitest";
import { MAX_OUTPUT_CHARS, OutputBuffer } from "./outputBuffer";

describe("OutputBuffer", () => {
  it("keeps interleaved streams in order, merging consecutive chunks", () => {
    const b = new OutputBuffer();
    b.append("stdout", "a\n");
    b.append("stdout", "b\n");
    b.append("stderr", "oops\n");
    b.append("stdout", "c\n");
    expect(b.chunks).toEqual([
      { stream: "stdout", text: "a\nb\n" },
      { stream: "stderr", text: "oops\n" },
      { stream: "stdout", text: "c\n" },
    ]);
    expect(b.text("stdout")).toBe("a\nb\nc\n");
    expect(b.text("stderr")).toBe("oops\n");
  });
  it("stops at the cap and reports truncation", () => {
    const b = new OutputBuffer(10);
    expect(b.append("stdout", "12345678")).toBe("12345678");
    expect(b.append("stdout", "abcdef")).toBe("ab");
    expect(b.truncated).toBe(true);
    expect(b.append("stderr", "more")).toBe("");
    expect(b.text("stdout")).toBe("12345678ab");
  });
  it("ignores empty text", () => {
    const b = new OutputBuffer();
    b.append("stdout", "");
    expect(b.chunks).toEqual([]);
  });
  it("defaults to a 100k cap", () => expect(MAX_OUTPUT_CHARS).toBe(100_000));
});
