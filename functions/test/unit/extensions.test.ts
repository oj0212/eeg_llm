import { describe, expect, it } from "vitest";
import { SetExtensionRequest, checkExtension } from "../../src/logic/extensions.js";

describe("SetExtensionRequest", () => {
  const base = { courseId: "c", asgId: "a", uid: "u" };
  it("accepts an extension and a removal", () => {
    expect(SetExtensionRequest.safeParse({ ...base, extension: { dueAt: 10, reason: " medical " } }).success).toBe(true);
    expect(SetExtensionRequest.parse({ ...base, extension: { dueAt: 10, reason: " medical " } }).extension?.reason).toBe("medical");
    expect(SetExtensionRequest.safeParse({ ...base, extension: null }).success).toBe(true);
  });
  it("rejects a hard close before the new due time", () => {
    expect(SetExtensionRequest.safeParse({ ...base, extension: { dueAt: 10, hardCloseAt: 9 } }).success).toBe(false);
    expect(SetExtensionRequest.safeParse({ ...base, extension: { dueAt: 10, hardCloseAt: 10 } }).success).toBe(true);
  });
});

describe("checkExtension", () => {
  it("requires a later due time", () => {
    expect(checkExtension(11, 10)).toBeNull();
    expect(checkExtension(10, 10)).toMatch(/later/);
  });
});
