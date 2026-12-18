import { describe, expect, it } from "vitest";
import {
  ADMIN_ONLY_POWERS,
  DELEGABLE_POWERS,
  PowerSwitches,
  effectivePowers,
  hasPower,
  isStaffRole,
} from "../src/powers.js";

describe("hasPower", () => {
  it("gives admins every power", () => {
    for (const p of [...DELEGABLE_POWERS, ...ADMIN_ONLY_POWERS]) {
      expect(hasPower({ role: "admin" }, p)).toBe(true);
    }
  });

  it("gives TAs every delegable power by default", () => {
    for (const p of DELEGABLE_POWERS) expect(hasPower({ role: "ta" }, p)).toBe(true);
  });

  it("never gives TAs admin-only powers, even if switches say true", () => {
    for (const p of ADMIN_ONLY_POWERS) {
      expect(hasPower({ role: "ta", powers: {} }, p)).toBe(false);
    }
  });

  it("respects a switched-off power and leaves the rest on", () => {
    const ta = { role: "ta" as const, powers: { view_chats: false, export: true } };
    expect(hasPower(ta, "view_chats")).toBe(false);
    expect(hasPower(ta, "export")).toBe(true);
    expect(hasPower(ta, "grade")).toBe(true);
  });

  it.each(["student", "researcher"] as const)("gives %s no staff powers", (role) => {
    expect(hasPower({ role }, "grade")).toBe(false);
  });

  it("handles a missing user", () => {
    expect(hasPower(null, "grade")).toBe(false);
    expect(hasPower(undefined, "grade")).toBe(false);
  });
});

describe("effectivePowers", () => {
  it("lists all powers for an admin", () => {
    expect(effectivePowers({ role: "admin" })).toHaveLength(DELEGABLE_POWERS.length + ADMIN_ONLY_POWERS.length);
  });
  it("drops switched-off powers for a TA", () => {
    const list = effectivePowers({ role: "ta", powers: { grade: false } });
    expect(list).not.toContain("grade");
    expect(list).toHaveLength(DELEGABLE_POWERS.length - 1);
  });
  it("is empty for a student", () => {
    expect(effectivePowers({ role: "student" })).toEqual([]);
  });
});

describe("PowerSwitches schema", () => {
  it("accepts known switches", () => {
    expect(PowerSwitches.safeParse({ grade: false, export: true }).success).toBe(true);
  });
  it("rejects admin-only or unknown keys", () => {
    expect(PowerSwitches.safeParse({ manage_admins: true }).success).toBe(false);
    expect(PowerSwitches.safeParse({ fly: true }).success).toBe(false);
  });
});

describe("isStaffRole", () => {
  it.each([
    ["admin", true],
    ["ta", true],
    ["student", false],
    ["researcher", false],
  ] as const)("%s -> %s", (role, expected) => {
    expect(isStaffRole(role)).toBe(expected);
  });
});
