import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { api } from "../../lib/api";
import { friendlyError } from "../../lib/errors";

/** Shown on the lab projector. The rotating code refreshes itself. */
export function AccessCodePage() {
  const { courseId = "", asgId = "" } = useParams();
  const [state, setState] = useState<{ labCode: string; rotatingCode: string; secondsLeft: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .getAccessCode({ courseId, asgId })
      .then((r) => !cancelled && setState(r.data))
      .catch((e) => !cancelled && setError(friendlyError(e)));
    return () => {
      cancelled = true;
    };
  }, [courseId, asgId, tick]);

  // Count down locally; refetch when the code rotates.
  const loaded = state !== null;
  useEffect(() => {
    if (!loaded) return;
    const id = setInterval(() => setState((s) => (s ? { ...s, secondsLeft: s.secondsLeft - 1 } : s)), 1000);
    return () => clearInterval(id);
  }, [loaded]);
  const expired = state !== null && state.secondsLeft <= 0;
  useEffect(() => {
    if (expired) setTick((t) => t + 1);
  }, [expired]);

  async function regenerate() {
    if (!window.confirm("Make a new fixed lab code? The old one stops working.")) return;
    const r = await api.getAccessCode({ courseId, asgId, regenerateLabCode: true });
    setState(r.data);
  }

  return (
    <div className="mx-auto max-w-3xl text-center">
      {error && <p role="alert" className="mb-4 text-sm text-brick-600">{error}</p>}
      {state && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-8">
            <p className="text-sm font-semibold uppercase tracking-wide text-teal-600">Rotating code</p>
            <p className="mt-4 font-mono text-6xl font-semibold tracking-[0.2em] text-navy-900" aria-live="polite">{state.rotatingCode}</p>
            <p className="mt-4 text-sm text-slate-500">Changes in {Math.max(state.secondsLeft, 0)}s</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-8">
            <p className="text-sm font-semibold uppercase tracking-wide text-teal-600">Fixed lab code</p>
            <p className="mt-4 font-mono text-6xl font-semibold tracking-[0.2em] text-navy-900">{state.labCode}</p>
            <button type="button" onClick={() => void regenerate()} className="mt-4 text-sm text-brick-600 hover:underline">Make a new code</button>
          </div>
        </div>
      )}
      <p className="mt-6 text-sm text-slate-500">Show the code that matches the assignment's access mode. A code unlocks one browser session per student.</p>
    </div>
  );
}
