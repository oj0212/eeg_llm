import { describe, expect, it } from "vitest";
import {
  ImportRosterRequest,
  emailsToRemove,
  mergeRosterEntry,
  parseRosterRows,
  type StoredRosterEntry,
} from "../../src/logic/roster.js";

describe("parseRosterRows", () => {
  it("normalises emails, trims fields and defaults the role to student", () => {
    const r = parseRosterRows([{ email: "  F2027@Pilani.BITS-Pilani.ac.in ", name: " Asha ", bitsId: "", section: "P1" }]);
    expect(r).toEqual({
      ok: true,
      rows: [{ email: "f2027@pilani.bits-pilani.ac.in", name: "Asha", bitsId: undefined, section: "P1", role: "student" }],
    });
  });
  it("reports every bad row with its row number and rejects the whole import", () => {
    const r = parseRosterRows([
      { email: "ok@x.com", name: "A" },
      { email: "not-an-email", name: "B" },
      { email: "c@x.com", name: "" },
      { email: "d@x.com", name: "D", role: "superuser" },
      "garbage",
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.map((e) => e.row)).toEqual([2, 3, 4, 5]);
      expect(r.errors[0]!.message).toContain("email");
      expect(r.errors[3]!.message).toMatch(/^row: /);
    }
  });
  it("rejects duplicate emails after normalisation", () => {
    const r = parseRosterRows([
      { email: "a@x.com", name: "A" },
      { email: "A@X.com ", name: "A again" },
    ]);
    expect(r).toEqual({ ok: false, errors: [{ row: 2, message: "duplicate email (first on row 1)" }] });
  });
  it("turns an empty section into undefined", () => {
    const r = parseRosterRows([{ email: "a@x.com", name: "A", section: " " }]);
    expect(r.ok && r.rows[0]!.section).toBeUndefined();
  });
});

describe("ImportRosterRequest", () => {
  it("requires at least one row and caps the size", () => {
    expect(ImportRosterRequest.safeParse({ courseId: "ca", rows: [] }).success).toBe(false);
    expect(ImportRosterRequest.safeParse({ courseId: "ca", rows: new Array(2001).fill({}) }).success).toBe(false);
    expect(ImportRosterRequest.parse({ courseId: "ca", rows: [{}] }).replace).toBe(false);
  });
});

describe("mergeRosterEntry", () => {
  const row = { email: "a@x.com", name: "Asha", role: "student" as const, section: "P1", bitsId: "2027A1" };

  it("creates a new entry for the course", () => {
    expect(mergeRosterEntry(undefined, row, "ca")).toEqual({
      email: "a@x.com",
      name: "Asha",
      bitsId: "2027A1",
      role: "student",
      courseIds: ["ca"],
      sections: { ca: "P1" },
      active: true,
    });
  });
  it("adds a course without losing others and reactivates the entry", () => {
    const existing: StoredRosterEntry = {
      email: "a@x.com",
      name: "Old",
      role: "student",
      courseIds: ["os"],
      sections: { os: "P3" },
      active: false,
    };
    const merged = mergeRosterEntry(existing, { ...row, bitsId: undefined }, "ca");
    expect(merged.courseIds).toEqual(["os", "ca"]);
    expect(merged.sections).toEqual({ os: "P3", ca: "P1" });
    expect(merged.active).toBe(true);
    expect(merged.bitsId).toBeUndefined();
  });
  it("does not duplicate a course already present and clears a removed section", () => {
    const existing: StoredRosterEntry = {
      email: "a@x.com",
      name: "A",
      bitsId: "OLD",
      role: "student",
      courseIds: ["ca"],
      sections: { ca: "P9" },
      active: true,
    };
    const merged = mergeRosterEntry(existing, { ...row, section: undefined, bitsId: undefined }, "ca");
    expect(merged.courseIds).toEqual(["ca"]);
    expect(merged.sections).toEqual({});
    expect(merged.bitsId).toBe("OLD");
  });
  it("never downgrades an existing TA or admin to student, and keeps their powers", () => {
    const ta: StoredRosterEntry = {
      email: "a@x.com",
      name: "TA",
      role: "ta",
      courseIds: ["ca"],
      sections: {},
      active: true,
      powers: { export: false },
    };
    const merged = mergeRosterEntry(ta, row, "ca");
    expect(merged.role).toBe("ta");
    expect(merged.powers).toEqual({ export: false });
  });
  it("lets an import promote a student to TA", () => {
    const student: StoredRosterEntry = { email: "a@x.com", name: "A", role: "student", courseIds: [], sections: {}, active: true };
    expect(mergeRosterEntry(student, { ...row, role: "ta" }, "ca").role).toBe("ta");
  });
});

describe("emailsToRemove", () => {
  it("lists course emails missing from the new import", () => {
    const rows = [{ email: "a@x.com", name: "A", role: "student" as const, bitsId: undefined, section: undefined }];
    expect(emailsToRemove(["a@x.com", "b@x.com"], rows)).toEqual(["b@x.com"]);
  });
});
