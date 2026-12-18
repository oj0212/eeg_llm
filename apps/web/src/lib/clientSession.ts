/**
 * One id per browser tab session. A lab-code unlock is bound to it, so
 * opening the assignment on another device or tab needs the code again.
 */
const KEY = "platform.clientSessionId";

export function clientSessionId(storage: Pick<Storage, "getItem" | "setItem"> = sessionStorage): string {
  const existing = storage.getItem(KEY);
  if (existing && existing.length >= 8) return existing;
  const id = crypto.randomUUID();
  storage.setItem(KEY, id);
  return id;
}
