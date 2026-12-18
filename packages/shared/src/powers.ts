/**
 * Staff powers. TAs start with every delegable power switched on; an admin
 * can switch any of them off per TA. Admin-only powers can never be
 * delegated, so a TA can never remove an admin or grant themselves powers.
 */
import { z } from "zod";
import type { Role } from "./schema.js";

export const DELEGABLE_POWERS = [
  "grade",
  "release_grades",
  "view_chats",
  "view_identities",
  "export",
  "edit_assignments",
  "publish_materials",
  "grant_extensions",
  "manage_experiments",
  "manage_roster",
] as const;

export const ADMIN_ONLY_POWERS = ["manage_admins", "manage_powers", "delete_course"] as const;

export type DelegablePower = (typeof DELEGABLE_POWERS)[number];
export type AdminOnlyPower = (typeof ADMIN_ONLY_POWERS)[number];
export type Power = DelegablePower | AdminOnlyPower;

/** Per-TA switches. Absent means on. */
export const PowerSwitches = z
  .object(
    Object.fromEntries(DELEGABLE_POWERS.map((p) => [p, z.boolean().optional()])) as Record<
      DelegablePower,
      z.ZodOptional<z.ZodBoolean>
    >,
  )
  .strict();
export type PowerSwitches = z.infer<typeof PowerSwitches>;

export interface StaffIdentity {
  role: Role;
  powers?: PowerSwitches;
}

function isAdminOnly(power: Power): power is AdminOnlyPower {
  return (ADMIN_ONLY_POWERS as readonly string[]).includes(power);
}

export function hasPower(user: StaffIdentity | null | undefined, power: Power): boolean {
  if (!user) return false;
  if (user.role === "admin") return true;
  if (user.role !== "ta") return false;
  if (isAdminOnly(power)) return false;
  return user.powers?.[power] !== false;
}

/** The full list of powers a user effectively holds, for display and for custom claims. */
export function effectivePowers(user: StaffIdentity | null | undefined): Power[] {
  const all: Power[] = [...DELEGABLE_POWERS, ...ADMIN_ONLY_POWERS];
  return all.filter((p) => hasPower(user, p));
}

export function isStaffRole(role: Role): boolean {
  return role === "admin" || role === "ta";
}
