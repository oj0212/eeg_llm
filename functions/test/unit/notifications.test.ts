import { describe, expect, it } from "vitest";
import {
  assignmentNotifications,
  becamePublished,
  chunk,
  dueForPublishing,
  materialNotifications,
} from "../../src/logic/notifications.js";

const NOW = Date.UTC(2027, 0, 10);
const doc = (status: "draft" | "scheduled" | "published" | "archived") => ({ status, title: "L1" });

describe("becamePublished", () => {
  it.each([
    [undefined, doc("published"), true],
    [doc("draft"), doc("published"), true],
    [doc("scheduled"), doc("published"), true],
    [doc("published"), doc("published"), false],
    [doc("draft"), doc("draft"), false],
    [doc("published"), doc("archived"), false],
    [doc("published"), undefined, false],
  ])("%j -> %j is %s", (before, after, expected) => {
    expect(becamePublished(before, after)).toBe(expected);
  });
});

describe("materialNotifications", () => {
  const enrollments = [
    { uid: "s1", section: "P1" },
    { uid: "s2", section: "P2" },
    { uid: "s3" },
  ];
  it("notifies every enrolled student with a deterministic id", () => {
    const n = materialNotifications("ca", "m1", { kind: "lab", status: "published", title: "Lab 3" }, enrollments, NOW);
    expect(n.map((x) => x.uid)).toEqual(["s1", "s2", "s3"]);
    expect(new Set(n.map((x) => x.id))).toEqual(new Set(["material-ca-m1"]));
    expect(n[0]!.data).toEqual({
      kind: "material",
      title: "New lab sheet",
      body: "Lab 3",
      link: "/courses/ca/materials/m1",
      courseId: "ca",
      read: false,
      createdAt: NOW,
    });
  });
  it("respects the audience", () => {
    const n = materialNotifications(
      "ca",
      "m1",
      { kind: "slides", status: "published", title: "L1", audience: { sections: ["P2"] } },
      enrollments,
      NOW,
    );
    expect(n.map((x) => x.uid)).toEqual(["s2"]);
    expect(n[0]!.data.title).toBe("New lecture slides");
  });
  it("falls back to a generic heading for unknown kinds", () => {
    const n = materialNotifications("ca", "m1", { kind: "weird", status: "published", title: "X" }, [{ uid: "s1" }], NOW);
    expect(n[0]!.data.title).toBe("New course material");
  });
});

describe("assignmentNotifications", () => {
  it("includes the due time and links to the assignment", () => {
    const n = assignmentNotifications(
      "ca",
      "a1",
      { status: "published", title: "Lab 1", window: { dueAt: NOW } },
      [{ uid: "s1" }],
      NOW,
    );
    expect(n[0]!.id).toBe("assignment-ca-a1");
    expect(n[0]!.data.body).toContain("2027-01-10T00:00:00.000Z");
    expect(n[0]!.data.link).toBe("/courses/ca/assignments/a1");
  });
});

describe("chunk", () => {
  it("splits into batches under Firestore's limit", () => {
    const items = Array.from({ length: 1000 }, (_, i) => i);
    const parts = chunk(items);
    expect(parts.map((p) => p.length)).toEqual([450, 450, 100]);
  });
  it("returns no batches for no items", () => {
    expect(chunk([])).toEqual([]);
  });
  it("rejects a size below one", () => {
    expect(() => chunk([1], 0)).toThrow();
  });
});

describe("dueForPublishing", () => {
  it("returns scheduled items whose time has come, inclusive", () => {
    const items = [
      { id: "a", status: "scheduled" as const, publishAt: NOW },
      { id: "b", status: "scheduled" as const, publishAt: NOW + 1 },
      { id: "c", status: "draft" as const, publishAt: NOW - 1 },
      { id: "d", status: "scheduled" as const },
      { id: "e", status: "published" as const, publishAt: NOW - 1 },
    ];
    expect(dueForPublishing(items, NOW)).toEqual(["a"]);
  });
});
