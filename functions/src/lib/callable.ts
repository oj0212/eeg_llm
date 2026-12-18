/**
 * Shared plumbing for callable functions: auth required, input validated
 * with zod, staff identity read from custom claims, errors mapped to codes
 * the client understands.
 */
import { HttpsError, type CallableRequest } from "firebase-functions/v2/https";
import type { z } from "zod";
import { DELEGABLE_POWERS, type PowerSwitches, type Role, type StaffIdentity } from "@platform/shared";

export interface Caller {
  uid: string;
  email: string | undefined;
  identity: StaffIdentity;
}

export function requireCaller(request: CallableRequest<unknown>): Caller {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const token = request.auth.token as Record<string, unknown>;
  const role = (token.role as Role | undefined) ?? "student";
  const granted = Array.isArray(token.powers) ? (token.powers as string[]) : [];
  // Rebuild switches from the claim list so hasPower() works on the server.
  const powers: PowerSwitches = {};
  for (const p of DELEGABLE_POWERS) powers[p] = granted.includes(p);
  return { uid: request.auth.uid, email: token.email as string | undefined, identity: { role, powers } };
}

export function parseInput<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpsError("invalid-argument", issue ? `${issue.path.join(".")}: ${issue.message}` : "Invalid input.");
  }
  return parsed.data;
}
