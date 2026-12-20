import { describe, expect, it, vi } from "vitest";
import { PythonRunner } from "./pythonRunner";
import type { FromWorker, ToWorker } from "./protocol";

/** A fake worker driven by a script, so the runner's control flow is tested without Pyodide. */
class FakeWorker {
  listeners: ((e: MessageEvent<FromWorker>) => void)[] = [];
  terminated = false;
  constructor(private script: (msg: ToWorker, emit: (m: FromWorker) => void) => void) {}
  addEventListener(_t: string, fn: (e: MessageEvent<FromWorker>) => void) {
    this.listeners.push(fn);
  }
  removeEventListener(_t: string, fn: (e: MessageEvent<FromWorker>) => void) {
    this.listeners = this.listeners.filter((f) => f !== fn);
  }
  postMessage(msg: ToWorker) {
    queueMicrotask(() => this.script(msg, (m) => this.listeners.forEach((l) => l({ data: m } as MessageEvent<FromWorker>))));
  }
  terminate() {
    this.terminated = true;
  }
}

describe("PythonRunner", () => {
  it("streams output and resolves with the result", async () => {
    const w = new FakeWorker((msg, emit) => {
      emit({ type: "ready" });
      emit({ type: "output", id: msg.id, stream: "stdout", text: "5\n" });
      emit({ type: "output", id: 999, stream: "stdout", text: "other run\n" });
      emit({ type: "done", id: msg.id, ok: true, durationMs: 3 });
    });
    const r = new PythonRunner(() => w as unknown as Worker);
    const seen: string[] = [];
    const ready: boolean[] = [];
    r.onReady((x) => ready.push(x));
    const result = await r.run("print(5)", "", (_s, t) => seen.push(t));
    expect(result).toEqual({ ok: true, timedOut: false, durationMs: 3, stdout: "5\n", stderr: "", truncated: false });
    expect(seen).toEqual(["5\n"]);
    expect(ready).toEqual([false, true]);
  });

  it("reports Python errors as a failed run", async () => {
    const w = new FakeWorker((msg, emit) => {
      emit({ type: "output", id: msg.id, stream: "stderr", text: "NameError: x\n" });
      emit({ type: "done", id: msg.id, ok: false, durationMs: 1 });
    });
    const result = await new PythonRunner(() => w as unknown as Worker).run("x", "", () => undefined);
    expect(result).toMatchObject({ ok: false, timedOut: false, stderr: "NameError: x\n" });
  });

  it("kills the worker on timeout and starts a fresh one next time", async () => {
    vi.useFakeTimers();
    const workers: FakeWorker[] = [];
    const r = new PythonRunner(() => {
      const w = new FakeWorker((msg, emit) => emit({ type: "ready" }));
      workers.push(w);
      return w as unknown as Worker;
    });
    r.warmUp();
    workers[0]!.postMessage({ type: "run", id: 0, code: "", stdin: "" });
    await vi.advanceTimersByTimeAsync(0);
    expect(r.ready).toBe(true);
    const p = r.run("while True: pass", "", () => undefined, 1000);
    await vi.advanceTimersByTimeAsync(1001);
    const result = await p;
    expect(result.timedOut).toBe(true);
    expect(result.stderr).toContain("longer than 1 seconds");
    expect(workers[0]!.terminated).toBe(true);
    // A replacement interpreter starts immediately, not on the next run.
    expect(workers).toHaveLength(2);
    void r.run("print(1)", "", () => undefined);
    expect(workers).toHaveLength(2);
    r.dispose();
    vi.useRealTimers();
  });

  it("gives extra time when Python has not loaded yet", async () => {
    vi.useFakeTimers();
    const w = new FakeWorker(() => undefined);
    const r = new PythonRunner(() => w as unknown as Worker);
    const p = r.run("print(1)", "", () => undefined, 1000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(w.terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(30_000);
    expect((await p).timedOut).toBe(true);
    vi.useRealTimers();
  });

  it("reports a failure to load Python", async () => {
    const w = new FakeWorker((_m, emit) => emit({ type: "load-error", message: "wasm blocked" }));
    const out: string[] = [];
    const result = await new PythonRunner(() => w as unknown as Worker).run("print(1)", "", (_s, t) => out.push(t));
    expect(result.ok).toBe(false);
    expect(out[0]).toContain("Python could not start: wasm blocked");
    expect(w.terminated).toBe(true);
  });
});
