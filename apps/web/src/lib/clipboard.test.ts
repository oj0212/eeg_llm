import { describe, expect, it } from "vitest";
import { ClipboardTracker } from "./clipboard";

describe("ClipboardTracker", () => {
  it("treats text copied inside the page as internal, ignoring whitespace differences", () => {
    const c = new ClipboardTracker();
    c.record("def f(x):\n    return x");
    expect(c.isInternal("def f(x):\r\n  return x ")).toBe(true);
    expect(c.isInternal("something from a website")).toBe(false);
    expect(c.isInternal("   ")).toBe(false);
  });
  it("ignores empty copies and forgets the oldest after 30", () => {
    const c = new ClipboardTracker();
    c.record("  ");
    for (let i = 0; i < 31; i++) c.record(`item ${i}`);
    expect(c.isInternal("item 0")).toBe(false);
    expect(c.isInternal("item 30")).toBe(true);
    c.record("item 5");
    expect(c.isInternal("item 5")).toBe(true);
  });
  it("records copy and cut events from the document, and detaches", () => {
    const c = new ClipboardTracker();
    const detach = c.attach(document);
    const copy = new Event("copy") as ClipboardEvent;
    Object.defineProperty(copy, "clipboardData", { value: { getData: () => "copied from chat" } });
    document.dispatchEvent(copy);
    expect(c.isInternal("copied from chat")).toBe(true);
    const cut = new Event("cut") as ClipboardEvent;
    Object.defineProperty(cut, "clipboardData", { value: { getData: () => "" } });
    document.dispatchEvent(cut);
    detach();
    const late = new Event("copy") as ClipboardEvent;
    Object.defineProperty(late, "clipboardData", { value: { getData: () => "after detach" } });
    document.dispatchEvent(late);
    expect(c.isInternal("after detach")).toBe(false);
  });
});
