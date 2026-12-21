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

function withoutPath(value: unknown, path: (string | number)[]): unknown {
  if (path.length === 0 || value === null || typeof value !== "object") return value;
  const [head, ...rest] = path;
  if (Array.isArray(value)) return value.map((v, i) => (i === head ? withoutPath(v, rest) : v));
  const obj = value as Record<string, unknown>;
  if (rest.length === 0) {
    const { [head as string]: _removed, ...others } = obj;
    return others;
  }
  return { ...obj, [head as string]: withoutPath(obj[head as string], rest) };
}

/**
 * The Firebase client SDK sends `undefined` fields as `null`, so `{ sessionId: undefined }`
 * arrives as `{ sessionId: null }` and fails an `.optional()` schema. Object fields that are
 * null where the schema does not accept null are read as absent; nulls the schema accepts
 * (e.g. `maxSubmissions: null`) are kept.
 */
export function parseInput<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  let input = data;
  let parsed = schema.safeParse(input);
  for (let i = 0; i < 20 && !parsed.success; i++) {
    const nullIssues = parsed.error.issues.filter(
      (x) => x.code === "invalid_type" && x.received === "null" && typeof x.path[x.path.length - 1] === "string",
    );
    if (nullIssues.length === 0) break;
    for (const issue of nullIssues) input = withoutPath(input, issue.path);
    parsed = schema.safeParse(input);
  }
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpsError("invalid-argument", issue ? `${issue.path.join(".")}: ${issue.message}` : "Invalid input.");
  }
  return parsed.data;
}
