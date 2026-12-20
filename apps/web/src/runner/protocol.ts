/** Messages between the page and the Python worker. */
export type ToWorker = { type: "run"; id: number; code: string; stdin: string };
export type FromWorker =
  | { type: "ready" }
  | { type: "output"; id: number; stream: "stdout" | "stderr"; text: string }
  | { type: "done"; id: number; ok: boolean; durationMs: number }
  | { type: "load-error"; message: string };
