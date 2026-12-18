import type { Answer } from "@platform/shared";

export type Answers = Record<string, Answer>;

/** Returns a new answers map with one question's answer merged in. */
export function withAnswer(answers: Answers, qId: string, patch: Answer): Answers {
  return { ...answers, [qId]: { ...(answers[qId] ?? {}), ...patch } };
}

export function isAnswered(a: Answer | undefined): boolean {
  if (!a) return false;
  return (a.text ?? "").trim() !== "" || (a.code ?? "").trim() !== "" || a.choice !== undefined;
}

export function wordCount(text: string): number {
  const t = text.trim();
  return t === "" ? 0 : t.split(/\s+/).length;
}

/** Debounced saver: coalesces rapid edits, always saves the latest value, reports state. */
export function createSaver<T>(
  save: (value: T) => Promise<void>,
  onState: (state: "saving" | "saved" | "error") => void,
  delayMs = 1200,
) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { value: T } | null = null;
  let inFlight: Promise<void> | null = null;

  async function flush(): Promise<void> {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (inFlight) await inFlight;
    if (!pending) return;
    const { value } = pending;
    pending = null;
    onState("saving");
    inFlight = save(value)
      .then(() => onState("saved"))
      .catch(() => {
        // Keep the value so the next edit or flush retries it.
        if (!pending) pending = { value };
        onState("error");
      })
      .finally(() => {
        inFlight = null;
      });
    await inFlight;
  }

  return {
    schedule(value: T) {
      pending = { value };
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void flush(), delayMs);
    },
    flush,
  };
}

export function formatDue(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
