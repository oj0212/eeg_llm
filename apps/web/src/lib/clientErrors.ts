import { api } from "./api";

export interface ClientErrorReport {
  message: string;
  stack?: string;
  componentStack?: string;
  url: string;
}

/** Sends each distinct error once, at most `max` per page load, and never throws. */
export function createErrorReporter(send: (r: ClientErrorReport) => Promise<unknown>, max = 5) {
  const seen = new Set<string>();
  return (error: unknown, componentStack?: string, url = typeof location === "undefined" ? "" : location.pathname) => {
    const err = error instanceof Error ? error : new Error(String(error));
    const key = `${err.message}|${url}`;
    if (seen.has(key) || seen.size >= max) return;
    seen.add(key);
    const report: ClientErrorReport = {
      message: err.message.slice(0, 500),
      url: url.slice(0, 300),
      ...(err.stack ? { stack: err.stack.slice(0, 4000) } : {}),
      ...(componentStack ? { componentStack: componentStack.slice(0, 4000) } : {}),
    };
    send(report).catch(() => {});
  };
}

export const reportClientError = createErrorReporter((r) => api.reportClientError(r));

/** Also catch errors outside React (event handlers, promises). */
export function installGlobalErrorReporting() {
  window.addEventListener("error", (e) => reportClientError(e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e) => reportClientError(e.reason));
}
