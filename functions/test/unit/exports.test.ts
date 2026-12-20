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

describe("toCsv", () => {
  it("quotes commas, quotes and newlines, and serialises objects", () => {
    const csv = toCsv([{ a: 'He said "hi", ok', b: "line1\nline2", c: { x: 1 }, d: null, e: 3 }], ["a", "b", "c", "d", "e"]);
    expect(csv).toBe('a,b,c,d,e\n"He said ""hi"", ok","line1\nline2","{""x"":1}",,3\n');
  });
  it("neutralises spreadsheet formulas", () => {
    expect(toCsv([{ a: "=HYPERLINK(1)" }, { a: "+1" }, { a: "-2" }, { a: "@x" }], ["a"])).toBe("a\n'=HYPERLINK(1)\n'+1\n'-2\n'@x\n");
  });
  it("writes a header for no rows", () => expect(toCsv([], ["a", "b"])).toBe("a,b\n"));
});

describe("toJsonl", () => {
  it("writes one object per line", () => {
    expect(toJsonl([{ a: 1 }, { b: "x" }])).toBe('{"a":1}\n{"b":"x"}\n');
    expect(toJsonl([])).toBe("");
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
