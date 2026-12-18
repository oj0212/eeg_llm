/**
 * Changing someone's role or TA powers. Only admins may do this (the
 * manage_powers / manage_admins powers are never delegable), and the last
 * admin can never be removed, so the platform cannot be locked out.
 */
import { z } from "zod";
import { PowerSwitches, Role, effectivePowers, hasPower, type StaffIdentity } from "@platform/shared";

export const SetStaffRequest = z.object({
  targetUid: z.string().min(1),
  role: Role.optional(),
  powers: PowerSwitches.optional(),
});
export type SetStaffRequest = z.infer<typeof SetStaffRequest>;

export type StaffChangeResult =
  | {
      ok: true;
      next: { role: z.infer<typeof Role>; powers: z.infer<typeof PowerSwitches> };
      claims: { role: z.infer<typeof Role>; powers: string[] };
    }
  | { ok: false; reason: "not_allowed" | "last_admin" | "nothing_to_change" | "powers_only_for_tas" };

export function planStaffChange(
  actor: StaffIdentity,
  target: { role: z.infer<typeof Role>; powers?: z.infer<typeof PowerSwitches> },
  request: SetStaffRequest,
  adminCount: number,
): StaffChangeResult {
  if (request.role === undefined && request.powers === undefined) return { ok: false, reason: "nothing_to_change" };
  if (!hasPower(actor, "manage_powers")) return { ok: false, reason: "not_allowed" };

  const nextRole = request.role ?? target.role;
  if (target.role === "admin" && nextRole !== "admin" && adminCount <= 1) {
    return { ok: false, reason: "last_admin" };
  }
  if (request.powers !== undefined && nextRole !== "ta") return { ok: false, reason: "powers_only_for_tas" };

  const nextPowers = nextRole === "ta" ? { ...(target.powers ?? {}), ...(request.powers ?? {}) } : {};
  return {
    ok: true,
    next: { role: nextRole, powers: nextPowers },
    claims: { role: nextRole, powers: effectivePowers({ role: nextRole, powers: nextPowers }) },
  };
}
