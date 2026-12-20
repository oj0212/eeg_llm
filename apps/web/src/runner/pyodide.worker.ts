/// <reference lib="webworker" />
/**
 * Runs student Python in a Web Worker with Pyodide, so a slow or infinite
 * program never blocks the page; the page kills the worker on timeout.
 * Each run gets fresh globals. input() reads from the stdin text provided.
 */
import { loadPyodide, type PyodideInterface } from "pyodide";
import type { FromWorker, ToWorker } from "./protocol";
import { cleanTraceback } from "./traceback";

const post = (m: FromWorker) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);
let pyodide: Promise<PyodideInterface> | null = null;

function load(): Promise<PyodideInterface> {
  pyodide ??= loadPyodide({ indexURL: new URL("/pyodide/", self.location.origin).href }).then((py) => {
    post({ type: "ready" });
    return py;
  });
  return pyodide;
}

self.onmessage = async (event: MessageEvent<ToWorker>) => {
  const msg = event.data;
  if (msg.type !== "run") return;
  let py: PyodideInterface;
  try {
    py = await load();
  } catch (e) {
    post({ type: "load-error", message: e instanceof Error ? e.message : String(e) });
    return;
  }
  const started = performance.now();
  const lines = msg.stdin.split("\n");
  py.setStdout({ batched: (text) => post({ type: "output", id: msg.id, stream: "stdout", text: text + "\n" }) });
  py.setStderr({ batched: (text) => post({ type: "output", id: msg.id, stream: "stderr", text: text + "\n" }) });
  py.setStdin({ stdin: () => (lines.length > 0 ? lines.shift()! : null) as string });
  const globals = py.globals.get("dict")();
  try {
    await py.runPythonAsync(msg.code, { globals });
    post({ type: "done", id: msg.id, ok: true, durationMs: performance.now() - started });
  } catch (e) {
    // Python exceptions arrive as PythonError with the full traceback in message.
    const text = cleanTraceback(e instanceof Error ? e.message : String(e));
    post({ type: "output", id: msg.id, stream: "stderr", text });
    post({ type: "done", id: msg.id, ok: false, durationMs: performance.now() - started });
  } finally {
    globals.destroy();
  }
};

// Start loading as soon as the worker exists, so the first run is fast.
void load();
