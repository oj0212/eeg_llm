/** Page-side controller for the Python worker: streaming output, timeout, restart. */
import { OutputBuffer, type Stream } from "./outputBuffer";
import type { FromWorker } from "./protocol";

export interface RunResult {
  ok: boolean;
  timedOut: boolean;
  durationMs: number;
  stdout: string;
  stderr: string;
  truncated: boolean;
}

export const DEFAULT_TIMEOUT_MS = 10_000;

export class PythonRunner {
  private worker: Worker | null = null;
  private nextId = 1;
  private readyListeners: ((ready: boolean) => void)[] = [];
  ready = false;

  constructor(private readonly makeWorker: () => Worker = () => new Worker(new URL("./pyodide.worker.ts", import.meta.url), { type: "module" })) {}

  /** Starts loading Python in the background. */
  warmUp(): void {
    this.ensure();
  }

  onReady(fn: (ready: boolean) => void): () => void {
    this.readyListeners.push(fn);
    fn(this.ready);
    return () => {
      this.readyListeners = this.readyListeners.filter((f) => f !== fn);
    };
  }

  private setReady(r: boolean) {
    this.ready = r;
    for (const fn of this.readyListeners) fn(r);
  }

  private ensure(): Worker {
    if (!this.worker) {
      this.worker = this.makeWorker();
      this.worker.addEventListener("message", (e: MessageEvent<FromWorker>) => {
        if (e.data.type === "ready") this.setReady(true);
      });
    }
    return this.worker;
  }

  private kill() {
    this.worker?.terminate();
    this.worker = null;
    this.setReady(false);
  }

  run(code: string, stdin: string, onOutput: (stream: Stream, text: string) => void, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<RunResult> {
    const worker = this.ensure();
    const id = this.nextId++;
    const buffer = new OutputBuffer();
    const started = performance.now();
    return new Promise<RunResult>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const finish = (r: Omit<RunResult, "stdout" | "stderr" | "truncated">) => {
        if (timer) clearTimeout(timer);
        worker.removeEventListener("message", listener);
        resolve({ ...r, stdout: buffer.text("stdout"), stderr: buffer.text("stderr"), truncated: buffer.truncated });
      };
      const listener = (e: MessageEvent<FromWorker>) => {
        const m = e.data;
        if (m.type === "load-error") {
          onOutput("stderr", `Python could not start: ${m.message}\n`);
          buffer.append("stderr", m.message);
          this.kill();
          finish({ ok: false, timedOut: false, durationMs: performance.now() - started });
        } else if (m.type === "output" && m.id === id) {
          const kept = buffer.append(m.stream, m.text);
          if (kept) onOutput(m.stream, kept);
        } else if (m.type === "done" && m.id === id) {
          finish({ ok: m.ok, timedOut: false, durationMs: m.durationMs });
        }
      };
      worker.addEventListener("message", listener);
      // The timeout starts when the run is sent; it includes first-time loading only if Python is not ready yet.
      timer = setTimeout(() => {
        this.kill();
        // Start a fresh interpreter right away so the next run is ready.
        this.ensure();
        const note = `\nStopped: the program ran longer than ${Math.round(timeoutMs / 1000)} seconds.\n`;
        buffer.append("stderr", note);
        onOutput("stderr", note);
        finish({ ok: false, timedOut: true, durationMs: performance.now() - started });
      }, this.ready ? timeoutMs : timeoutMs + 30_000);
      worker.postMessage({ type: "run", id, code, stdin });
    });
  }

  dispose(): void {
    this.kill();
  }
}

/** One runner per page. */
let shared: PythonRunner | null = null;
export function pythonRunner(): PythonRunner {
  shared ??= new PythonRunner();
  return shared;
}
