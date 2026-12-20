import { describe, expect, it } from "vitest";
import { DEMO_ACCOUNTS } from "./demo";
// @ts-expect-error plain .mjs without types
import { DEMO_LOGINS, STAFF, STUDENTS } from "../../../../infra/demo/data.mjs";

describe("demo accounts", () => {
  it("match the people the demo seeds onto the roster", () => {
    const roster = new Map([...STAFF, ...STUDENTS].map((p: { email: string; name: string }) => [p.email, p.name]));
    for (const a of DEMO_ACCOUNTS) expect(roster.get(a.email)).toBe(a.name);
    expect(DEMO_ACCOUNTS.map((a) => a.email)).toEqual(DEMO_LOGINS.map((p: { email: string }) => p.email));
  });
});
