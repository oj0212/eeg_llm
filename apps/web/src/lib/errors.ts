/** Turns Firebase errors into one plain sentence for the user. */
export function friendlyError(error: unknown): string {
  const e = error as { code?: string; message?: string } | null;
  const code = e?.code ?? "";
  const message = e?.message ?? "";
  // Blocking-function rejections arrive as auth/internal-error with our message embedded.
  const embedded = message.match(/"message":"([^"]+)"/)?.[1] ?? message.match(/HTTP Cloud Function returned an error: (.+)/)?.[1];
  if (embedded) return embedded;
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return "Sign-in was cancelled.";
  if (code === "auth/network-request-failed" || code === "unavailable") return "Network problem. Check your connection and try again.";
  if (code.endsWith("permission-denied")) return "You do not have permission to do that.";
  if (code.endsWith("not-found")) return "Not found.";
  if (code.endsWith("invalid-argument") && message) return message;
  return "Something went wrong. Please try again.";
}
