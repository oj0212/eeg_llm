import { describe, expect, it } from "vitest";
import { paths } from "../src/paths.js";

describe("paths", () => {
  it("builds every path without stray slashes", () => {
    const all = [
      paths.user("u"),
      paths.rosterEntry("A@B.com"),
      paths.course("c"),
      paths.enrollment("c", "u"),
      paths.material("c", "m"),
      paths.assignment("c", "a"),
      paths.question("c", "a", "q"),
      paths.notification("u", "n"),
      paths.notifications("u"),
      paths.auditLog("x"),
      paths.materialFile("c", "m", "f.pdf"),
    ];
    for (const p of all) expect(p).not.toMatch(/\/\/|^\/|\/$/);
  });
  it("lower-cases roster emails so lookups are case-insensitive", () => {
    expect(paths.rosterEntry("F2023@Pilani.BITS-Pilani.ac.in")).toBe("roster/f2023@pilani.bits-pilani.ac.in");
  });
  it("has an even number of segments for documents and odd for collections", () => {
    expect(paths.question("c", "a", "q").split("/")).toHaveLength(6);
    expect(paths.notifications("u").split("/")).toHaveLength(3);
  });
});
