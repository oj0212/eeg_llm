import { describe, expect, it } from "vitest";
import { planStaffChange } from "../../src/logic/staff.js";

const admin = { role: "admin" as const };
const ta = { role: "ta" as const };

describe("planStaffChange", () => {
  it("lets an admin switch off a TA power and computes new claims", () => {
    const r = planStaffChange(admin, { role: "ta" }, { targetUid: "t", powers: { view_chats: false } }, 2);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.next).toEqual({ role: "ta", powers: { view_chats: false } });
      expect(r.claims.powers).not.toContain("view_chats");
      expect(r.claims.powers).toContain("grade");
    }
  });
  it("merges new switches with existing ones", () => {
    const r = planStaffChange(admin, { role: "ta", powers: { export: false } }, { targetUid: "t", powers: { grade: false } }, 2);
    expect(r.ok && r.next.powers).toEqual({ export: false, grade: false });
  });
  it("refuses TAs, even with every delegable power", () => {
    expect(planStaffChange(ta, { role: "ta" }, { targetUid: "t", powers: { grade: false } }, 2)).toEqual({
      ok: false,
      reason: "not_allowed",
    });
  });
  it("refuses an empty request", () => {
    expect(planStaffChange(admin, { role: "ta" }, { targetUid: "t" }, 2)).toEqual({ ok: false, reason: "nothing_to_change" });
  });
  it("never removes the last admin", () => {
    expect(planStaffChange(admin, { role: "admin" }, { targetUid: "a", role: "ta" }, 1)).toEqual({
      ok: false,
      reason: "last_admin",
    });
  });
  it("allows demoting an admin when another admin remains", () => {
    const r = planStaffChange(admin, { role: "admin" }, { targetUid: "a", role: "ta" }, 2);
    expect(r.ok && r.next).toEqual({ role: "ta", powers: {} });
  });
  it("promotes a student to admin with every power", () => {
    const r = planStaffChange(admin, { role: "student" }, { targetUid: "s", role: "admin" }, 1);
    expect(r.ok && r.claims.powers).toContain("manage_admins");
    expect(r.ok && r.next.powers).toEqual({});
  });
  it("rejects power switches for non-TAs", () => {
    expect(planStaffChange(admin, { role: "student" }, { targetUid: "s", powers: { grade: false } }, 2)).toEqual({
      ok: false,
      reason: "powers_only_for_tas",
    });
  });
  it("clears powers when a TA becomes a student", () => {
    const r = planStaffChange(admin, { role: "ta", powers: { grade: false } }, { targetUid: "t", role: "student" }, 2);
    expect(r.ok && r.next).toEqual({ role: "student", powers: {} });
    expect(r.ok && r.claims.powers).toEqual([]);
  });
});
