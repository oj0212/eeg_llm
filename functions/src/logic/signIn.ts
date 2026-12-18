/**
 * Who may sign in. Only emails on an allowed domain AND on the roster get in.
 * The roster decides the role, so nobody can make themselves staff.
 */
import { z } from "zod";
import { Role, effectivePowers, PowerSwitches, type Power } from "@platform/shared";

export const RosterEntry = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(120),
  bitsId: z.string().max(40).optional(),
  role: Role,
  courseIds: z.array(z.string().min(1)).default([]),
  sections: z.record(z.string(), z.string()).default({}),
  powers: PowerSwitches.optional(),
  active: z.boolean().default(true),
});
export type RosterEntry = z.infer<typeof RosterEntry>;

export interface SignInClaims {
  role: z.infer<typeof Role>;
  powers: Power[];
}

export type SignInDecision =
  | { allow: true; claims: SignInClaims }
  | { allow: false; reason: "no_email" | "unverified_email" | "domain_not_allowed" | "not_on_roster" | "inactive" };

export function emailDomain(email: string): string {
  const at = email.lastIndexOf("@");
  return at === -1 ? "" : email.slice(at + 1).toLowerCase();
}

/**
 * Staff (admins, TAs) may use any domain, because a professor's or external
 * TA's account may differ; students must be on an allowed domain.
 */
export function decideSignIn(
  user: { email?: string | null; emailVerified?: boolean },
  roster: RosterEntry | null,
  allowedDomains: readonly string[],
): SignInDecision {
  if (!user.email) return { allow: false, reason: "no_email" };
  if (user.emailVerified === false) return { allow: false, reason: "unverified_email" };
  if (!roster) return { allow: false, reason: "not_on_roster" };
  if (!roster.active) return { allow: false, reason: "inactive" };
  const domains = allowedDomains.map((d) => d.toLowerCase().trim());
  if (roster.role === "student" && !domains.includes(emailDomain(user.email))) {
    return { allow: false, reason: "domain_not_allowed" };
  }
  return {
    allow: true,
    claims: { role: roster.role, powers: effectivePowers({ role: roster.role, powers: roster.powers }) },
  };
}

export const SIGN_IN_MESSAGES: Record<Exclude<SignInDecision, { allow: true }>["reason"], string> = {
  no_email: "Sign in with your BITS Google account.",
  unverified_email: "Your email address is not verified.",
  domain_not_allowed: "Sign in with your BITS Pilani Google account.",
  not_on_roster: "You are not on the course roster. Contact your instructor.",
  inactive: "Your access has been turned off. Contact your instructor.",
};
