import { describe, expect, it } from "vitest";
import { EXPORT_COLUMNS, ExportRequest, pseudonym, scrub, toCsv, toJsonl } from "../../src/logic/exports.js";

describe("pseudonym", () => {
  it("is stable per salt, differs across uids and salts, and hides the uid", () => {
    expect(pseudonym("uid-1", "s")).toBe(pseudonym("uid-1", "s"));
    expect(pseudonym("uid-1", "s")).not.toBe(pseudonym("uid-2", "s"));
    expect(pseudonym("uid-1", "s")).not.toBe(pseudonym("uid-1", "t"));
    expect(pseudonym("uid-1", "s")).toMatch(/^P[0-9a-f]{10}$/);
  });
});

describe("scrub", () => {
  it("replaces uid with a pseudonym and drops identifying fields", () => {
    expect(scrub({ uid: "u1", name: "Asha", email: "a@x", bitsId: "2027", ip: "1.2.3.4", lastAttemptIp: "x", text: "hello" }, "salt")).toEqual({
      participant: pseudonym("u1", "salt"),
      text: "hello",
    });
  });
});

describe("ExportRequest", () => {
  it("defaults to pseudonymized CSV", () => {
    expect(ExportRequest.parse({ courseId: "c", kinds: ["chats"] })).toMatchObject({ pseudonymize: true, format: "csv" });
  });
  it("refuses an identity map with pseudonyms on, and empty kinds", () => {
    expect(ExportRequest.safeParse({ courseId: "c", kinds: ["identityMap"] }).success).toBe(false);
    expect(ExportRequest.safeParse({ courseId: "c", kinds: ["identityMap"], pseudonymize: false }).success).toBe(true);
    expect(ExportRequest.safeParse({ courseId: "c", kinds: [] }).success).toBe(false);
  });
  it("has columns for every row-based kind", () => {
    expect(Object.keys(EXPORT_COLUMNS).sort()).toEqual(["chats", "editorEvents", "grades", "materialViews", "submissions"]);
  });
});
