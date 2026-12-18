import { describe, expect, it } from "vitest";
import { SIGN_IN_MESSAGES, decideSignIn, emailDomain, type RosterEntry } from "../../src/logic/signIn.js";

const DOMAINS = ["pilani.bits-pilani.ac.in"];
const entry = (over: Partial<RosterEntry> = {}): RosterEntry => ({
  email: "f20270001@pilani.bits-pilani.ac.in",
  name: "Student One",
  role: "student",
  courseIds: ["ca"],
  sections: { ca: "P1" },
  active: true,
  ...over,
});

describe("emailDomain", () => {
  it("returns the lower-cased domain", () => {
    expect(emailDomain("A@Pilani.BITS-Pilani.ac.in")).toBe("pilani.bits-pilani.ac.in");
  });
  it("returns empty for a string with no @", () => {
    expect(emailDomain("nobody")).toBe("");
  });
});

describe("decideSignIn", () => {
  const user = { email: "f20270001@pilani.bits-pilani.ac.in", emailVerified: true };

  it("admits a rostered student on an allowed domain with student claims", () => {
    expect(decideSignIn(user, entry(), DOMAINS)).toEqual({ allow: true, claims: { role: "student", powers: [] } });
  });
  it("rejects a user with no email", () => {
    expect(decideSignIn({ email: null }, entry(), DOMAINS)).toEqual({ allow: false, reason: "no_email" });
  });
  it("rejects an unverified email", () => {
    expect(decideSignIn({ ...user, emailVerified: false }, entry(), DOMAINS)).toMatchObject({ reason: "unverified_email" });
  });
  it("treats an unknown verification state as acceptable (Google accounts are verified)", () => {
    expect(decideSignIn({ email: user.email }, entry(), DOMAINS).allow).toBe(true);
  });
  it("rejects someone not on the roster", () => {
    expect(decideSignIn(user, null, DOMAINS)).toMatchObject({ reason: "not_on_roster" });
  });
  it("rejects a deactivated roster entry", () => {
    expect(decideSignIn(user, entry({ active: false }), DOMAINS)).toMatchObject({ reason: "inactive" });
  });
  it("rejects a student on another domain even if rostered", () => {
    expect(decideSignIn({ email: "x@gmail.com" }, entry(), DOMAINS)).toMatchObject({ reason: "domain_not_allowed" });
  });
  it("matches domains case-insensitively and ignores spaces in config", () => {
    expect(decideSignIn({ email: "X@PILANI.BITS-PILANI.AC.IN" }, entry(), [" Pilani.BITS-Pilani.ac.in "]).allow).toBe(true);
  });
  it("lets staff sign in from any domain and gives a TA all delegable powers minus switched-off ones", () => {
    const d = decideSignIn({ email: "prof@gmail.com" }, entry({ role: "ta", powers: { export: false } }), DOMAINS);
    expect(d.allow).toBe(true);
    if (d.allow) {
      expect(d.claims.role).toBe("ta");
      expect(d.claims.powers).toContain("grade");
      expect(d.claims.powers).not.toContain("export");
      expect(d.claims.powers).not.toContain("manage_admins");
    }
  });
  it("gives an admin every power", () => {
    const d = decideSignIn({ email: "prof@bits.ac.in" }, entry({ role: "admin" }), DOMAINS);
    expect(d.allow && d.claims.powers).toContain("manage_admins");
  });
  it("has a message for every rejection reason", () => {
    expect(Object.keys(SIGN_IN_MESSAGES).sort()).toEqual(
      ["domain_not_allowed", "inactive", "no_email", "not_on_roster", "unverified_email"].sort(),
    );
  });
});
