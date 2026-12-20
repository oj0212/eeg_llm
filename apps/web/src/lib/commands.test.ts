import { describe, expect, it } from "vitest";
import { buildCommands, filterCommands } from "./commands";

const courses = [{ id: "ca", title: "Computer Architecture" }];

describe("buildCommands", () => {
  it("gives students their courses and settings only", () => {
    const ids = buildCommands({ courses, staff: false, can: () => false }).map((c) => c.id);
    expect(ids).toEqual(["home", "course:ca", "theme-light", "theme-dark", "theme-system", "sign-out"]);
  });

  it("gives staff only the tools their powers allow", () => {
    const cmds = buildCommands({ courses, staff: true, can: (p) => p === "grade" || p === "view_chats" });
    const ids = cmds.map((c) => c.id);
    expect(ids).toContain("tool:ca:chats");
    expect(ids).toContain("tool:ca:students");
    expect(ids).not.toContain("tool:ca:roster");
    expect(ids[0]).toBe("admin");
    expect(ids).not.toContain("home");
    expect(ids).not.toContain("audit");
    expect(cmds.find((c) => c.id === "tool:ca:chats")?.to).toBe("/admin/courses/ca/chats");
  });

  it("gives admins everything", () => {
    const ids = buildCommands({ courses, staff: true, can: () => true }).map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(["tool:ca:roster", "tool:ca:experiments", "tool:ca:exports", "staff", "audit"]));
  });
});

describe("filterCommands", () => {
  const cmds = buildCommands({ courses, staff: true, can: () => true });
  it("returns everything for an empty query", () => expect(filterCommands(cmds, "  ")).toBe(cmds));
  it("matches every word across label, group and keywords, label starts first", () => {
    expect(filterCommands(cmds, "dark")[0]!.id).toBe("theme-dark");
    expect(filterCommands(cmds, "chats computer").map((c) => c.id)).toEqual(["tool:ca:chats"]);
    expect(filterCommands(cmds, "log out")[0]!.id).toBe("sign-out");
    expect(filterCommands(cmds, "zzz")).toEqual([]);
  });
  it("ranks a label that starts with the word above one that only contains it", () => {
    const r = filterCommands(cmds, "theme").map((c) => c.id);
    expect(r.indexOf("theme-system")).toBeGreaterThan(r.indexOf("theme-light"));
  });
});
