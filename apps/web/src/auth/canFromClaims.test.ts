import { describe, expect, it } from "vitest";
import { canFromClaims } from "./AuthProvider";

describe("canFromClaims", () => {
  it("is false when signed out", () => expect(canFromClaims(null, "grade")).toBe(false));
  it("is true for admins", () => expect(canFromClaims({ role: "admin", powers: [] }, "manage_admins")).toBe(true));
  it("follows the TA's claim list", () => {
    expect(canFromClaims({ role: "ta", powers: ["grade"] }, "grade")).toBe(true);
    expect(canFromClaims({ role: "ta", powers: ["grade"] }, "export")).toBe(false);
  });
  it("ignores power claims on students", () => expect(canFromClaims({ role: "student", powers: ["grade"] }, "grade")).toBe(false));
});
