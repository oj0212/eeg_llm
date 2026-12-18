/**
 * Integration test against the Firestore emulator (CI only):
 *   pnpm test:functions
 * Checks that roster changes flow into users/{uid} and course enrollments.
 */
import { beforeEach, describe, expect, it } from "vitest";

process.env.GCLOUD_PROJECT ??= "demo-platform";
const { db } = await import("../../src/lib/firebase.js");
const { syncUserFromRoster } = await import("../../src/auth.js");

async function clear() {
  for (const path of ["users", "courses/ca/enrollments", "courses/os/enrollments"]) {
    const snap = await db.collection(path).get();
    await Promise.all(snap.docs.map((d) => d.ref.delete()));
  }
}

describe("syncUserFromRoster", () => {
  beforeEach(clear);

  it("creates the user profile and one enrollment per course", async () => {
    await syncUserFromRoster("u1", {
      email: "a@pilani.bits-pilani.ac.in",
      name: "Asha",
      role: "student",
      courseIds: ["ca", "os"],
      sections: { ca: "P1" },
      active: true,
    });
    const user = await db.doc("users/u1").get();
    expect(user.get("role")).toBe("student");
    expect(user.get("courseIds")).toEqual(["ca", "os"]);
    expect((await db.doc("courses/ca/enrollments/u1").get()).get("section")).toBe("P1");
    expect((await db.doc("courses/os/enrollments/u1").get()).get("section")).toBeNull();
  });

  it("removes enrollments for courses dropped from the roster", async () => {
    const base = {
      email: "a@pilani.bits-pilani.ac.in",
      name: "Asha",
      role: "student" as const,
      sections: {},
      active: true,
    };
    await syncUserFromRoster("u1", { ...base, courseIds: ["ca", "os"] });
    await syncUserFromRoster("u1", { ...base, courseIds: ["ca"] });
    expect((await db.doc("courses/os/enrollments/u1").get()).exists).toBe(false);
    expect((await db.doc("courses/ca/enrollments/u1").get()).exists).toBe(true);
  });
});
