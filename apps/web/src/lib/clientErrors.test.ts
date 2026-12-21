import { describe, expect, it, vi } from "vitest";

vi.mock("./api", () => ({ api: { reportClientError: vi.fn() } }));
const { createErrorReporter } = await import("./clientErrors");

describe("createErrorReporter", () => {
  it("sends each distinct error once and caps the total", () => {
    const send = vi.fn(async (_r: unknown) => ({}));
    const report = createErrorReporter(send, 2);
    report(new Error("a"), undefined, "/x");
    report(new Error("a"), undefined, "/x");
    report("b", "at Comp", "/x");
    report(new Error("c"), undefined, "/x");
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]![0]).toMatchObject({ message: "b", componentStack: "at Comp", url: "/x" });
  });

  it("truncates long fields and swallows send failures", async () => {
    const send = vi.fn(async () => {
      throw new Error("offline");
    });
    const report = createErrorReporter(send);
    expect(() => report(new Error("m".repeat(900)), undefined, "/y")).not.toThrow();
    expect((send.mock.calls[0] as unknown as [{ message: string }])[0].message).toHaveLength(500);
  });
});
