import type { CallableRequest } from "firebase-functions/v2/https";

/** Client IP as Google's front end reports it (first X-Forwarded-For hop). */
export function clientIp(request: CallableRequest<unknown>): string | undefined {
  const forwarded = request.rawRequest.headers["x-forwarded-for"];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
  return first || request.rawRequest.ip || undefined;
}
