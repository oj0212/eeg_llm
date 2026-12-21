import { useCallback, useEffect, useState } from "react";
import { MODEL_KEYS, type ModelKey } from "@platform/shared";
import { ErrorBanner, PageTitle } from "../../components/Layout";
import { Skeleton } from "../../components/Skeleton";
import { MODEL_LABELS } from "../../components/ChatPanel";
import { api, type AiModelsInfo, type ModelMap, type ModelTestResult } from "../../lib/api";
import { explainModelError, mapProblems, optionsFor, priceLabel, sameMap } from "../../lib/aiModels";
import { friendlyError } from "../../lib/errors";

export function AiModelsPage() {
  const [info, setInfo] = useState<AiModelsInfo | null>(null);
  const [draft, setDraft] = useState<ModelMap | null>(null);
  const [results, setResults] = useState<Partial<Record<ModelKey, ModelTestResult>>>({});
  const [testedMap, setTestedMap] = useState<ModelMap | null>(null);
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.getAiModels({});
      setInfo(r.data);
      setDraft(r.data.models);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!info || !draft) return error ? <ErrorBanner message={error} /> : <Skeleton lines={6} />;

  const problems = mapProblems(draft);
  const changed = !sameMap(draft, info.models);
  const resultsMatchDraft = testedMap !== null && sameMap(testedMap, draft);

  async function test() {
    setBusy("test");
    setError(null);
    setSaved(false);
    try {
      const r = await api.testAiModels({ models: draft! });
      setResults(Object.fromEntries(r.data.results.map((x) => [x.key, x])));
      setTestedMap(draft);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  async function save(models: ModelMap | null) {
    setBusy("save");
    setError(null);
    try {
      await api.setAiModels({ models });
      await load();
      setSaved(true);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle
        title="AI models"
        subtitle="The OpenRouter model that answers when a student picks Claude, GPT or Gemini. Test them with the real key before term, and again whenever a vendor retires a model."
      />
      <ErrorBanner message={error} />

      <section className="rounded-xl border border-slate-200 bg-surface">
        {MODEL_KEYS.map((key) => {
          const options = optionsFor(key, info.catalogue);
          const entry = info.catalogue.find((c) => c.id === draft[key]);
          const price = priceLabel(entry);
          const result = resultsMatchDraft ? results[key] : undefined;
          const listId = `models-${key}`;
          return (
            <div key={key} className="grid gap-2 border-b border-slate-200 p-5 last:border-b-0 sm:grid-cols-[7rem_1fr]">
              <label htmlFor={`model-${key}`} className="pt-2 text-sm font-semibold text-ink">{MODEL_LABELS[key]}</label>
              <div className="min-w-0 space-y-1.5">
                <input
                  id={`model-${key}`}
                  list={listId}
                  value={draft[key]}
                  spellCheck={false}
                  onChange={(e) => {
                    setDraft({ ...draft, [key]: e.target.value.trim() });
                    setSaved(false);
                  }}
                  className="w-full rounded-md border border-slate-300 bg-canvas px-3 py-2 font-mono text-sm"
                />
                <datalist id={listId}>
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>{o.name}{priceLabel(o) ? ` (${priceLabel(o)})` : ""}</option>
                  ))}
                </datalist>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  {problems[key] ? (
                    <span className="text-brick-600">{problems[key]}</span>
                  ) : entry ? (
                    <span>{entry.name}{price ? `: ${price}` : ""}</span>
                  ) : info.catalogue.length > 0 ? (
                    <span className="text-amber-700">Not in OpenRouter's current list. Test it before saving.</span>
                  ) : null}
                  {draft[key] === info.defaults[key] && <span>Default</span>}
                </div>
                {result && (
                  <p role="status" className={`text-sm ${result.ok ? "text-teal-700" : "text-brick-600"}`}>
                    {result.ok ? `Answered in ${(result.latencyMs / 1000).toFixed(1)} s.` : explainModelError(result.error ?? "")}
                    {!result.ok && result.error && <span className="mt-0.5 block font-mono text-xs text-slate-500">{result.error}</span>}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy !== null || Object.keys(problems).length > 0} onClick={() => void test()} className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-40">
          {busy === "test" ? "Testing…" : "Test models"}
        </button>
        <button type="button" disabled={busy !== null || !changed || Object.keys(problems).length > 0} onClick={() => void save(draft)} className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-canvas hover:bg-ink/85 disabled:opacity-40">
          {busy === "save" ? "Saving…" : "Save"}
        </button>
        {info.custom && (
          <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm("Go back to the default models?")) void save(null); }} className="text-sm text-slate-600 hover:underline">
            Reset to defaults
          </button>
        )}
        {saved && <span role="status" className="text-sm text-teal-700">Saved. New chats use these models within a minute.</span>}
        {changed && !saved && <span className="text-sm text-slate-500">Unsaved changes</span>}
      </div>

      <div className="space-y-2 text-sm text-slate-600">
        <p>Testing sends each model one short message with the real key, which costs a fraction of a paisa.</p>
        <p>Changing a model during a study changes what students get from then on. Each chat records the exact model that answered, and the change is in the audit log.</p>
        {info.catalogueError && <p className="text-amber-700">OpenRouter's model list could not be loaded ({info.catalogueError}), so suggestions and prices are missing. You can still type a model id and test it.</p>}
      </div>
    </div>
  );
}
