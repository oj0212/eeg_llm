import { describe, expect, it } from "vitest";
import { friendlyError } from "./errors";

describe("friendlyError", () => {
  it("extracts the sign-in gate's message", () => {
    const err = {
      code: "auth/internal-error",
      message: 'Firebase: {"error":{"message":"You are not on the course roster. Contact your instructor.","status":"PERMISSION_DENIED"}}',
    };
    expect(friendlyError(err)).toBe("You are not on the course roster. Contact your instructor.");
  });
  it("extracts a blocking-function error in the other format", () => {
    expect(friendlyError({ message: "HTTP Cloud Function returned an error: Sign in with your BITS Pilani Google account." })).toBe(
      "Sign in with your BITS Pilani Google account.",
    );
  });
  it.each([
    [{ code: "auth/popup-closed-by-user" }, "Sign-in was cancelled."],
    [{ code: "auth/network-request-failed" }, "Network problem. Check your connection and try again."],
    [{ code: "functions/permission-denied" }, "You do not have permission to do that."],
    [{ code: "functions/not-found" }, "Not found."],
    [{ code: "functions/invalid-argument", message: "rows.0.email: Invalid email" }, "rows.0.email: Invalid email"],
    [{ code: "weird" }, "Something went wrong. Please try again."],
    [null, "Something went wrong. Please try again."],
  ])("%j -> %s", (err, expected) => {
    expect(friendlyError(err)).toBe(expected);
  });
});
