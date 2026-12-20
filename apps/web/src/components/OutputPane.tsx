import type { Stream } from "../runner/outputBuffer";

export interface OutputState {
  chunks: { stream: Stream; text: string }[];
  status: "idle" | "loading" | "running" | "done" | "error" | "timeout";
  durationMs: number | null;
  note: string | null;
}

export const emptyOutput: OutputState = { chunks: [], status: "idle", durationMs: null, note: null };

interface Props {
  state: OutputState;
  stdin: string;
  onStdin: (v: string) => void;
  onRun: () => void;
  onClear: () => void;
  canRun: boolean;
  runnable: boolean;
  pythonReady: boolean;
  runsLeft: number | null;
}

export function OutputPane({ state, stdin, onStdin, onRun, onClear, canRun, runnable, pythonReady, runsLeft }: Props) {
  const busy = state.status === "running" || state.status === "loading";
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-1.5">
        <button
          type="button"
          onClick={onRun}
          disabled={!canRun || !runnable || busy}
          title="Run (Ctrl+Enter)"
          className="rounded-md bg-teal-600 px-3 py-1 text-sm font-semibold text-white disabled:opacity-40"
        >
          {busy ? "Running…" : "Run"}
        </button>
        <button type="button" onClick={onClear} className="rounded-md px-2 py-1 text-sm text-slate-600 hover:bg-slate-100">Clear</button>
        <span className="text-xs text-slate-500">
          {!runnable ? "This language cannot run in the browser yet." : !canRun ? "Running code is off for this question." : !pythonReady ? "Python is loading…" : runsLeft !== null ? `${runsLeft} runs left` : ""}
        </span>
        {state.durationMs !== null && <span className="ml-auto text-xs text-slate-400">{Math.round(state.durationMs)} ms</span>}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[1fr_12rem]">
        <pre aria-label="Program output" aria-live="polite" className="min-h-0 overflow-auto bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-100">
          {state.chunks.length === 0 && state.status === "idle" && <span className="text-slate-500">Output appears here.</span>}
          {state.chunks.map((c, i) => (
            <span key={i} className={c.stream === "stderr" ? "text-red-300" : undefined}>{c.text}</span>
          ))}
          {state.note && <span className="text-amber-300">{state.note}</span>}
        </pre>
        <label className="flex min-h-0 flex-col border-l border-slate-200 p-2 text-xs text-slate-600">
          Input (stdin)
          <textarea value={stdin} onChange={(e) => onStdin(e.target.value)} spellCheck={false} className="mt-1 min-h-0 flex-1 resize-none rounded border border-slate-300 p-1 font-mono text-xs" />
        </label>
      </div>
    </div>
  );
}
