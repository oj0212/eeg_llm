/**
 * Editor activity events: the research record of how code was written.
 * The client batches them; the server validates, timestamps and stores them,
 * and decides itself whether a paste matches an AI answer.
 */
import { z } from "zod";
import { Language } from "./schema.js";

const ClientTs = z.number().int().nonnegative();

export const EditorEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("snapshot"), clientTs: ClientTs, language: Language, code: z.string().max(200_000) }),
  z.object({
    type: z.literal("run"),
    clientTs: ClientTs,
    language: Language,
    ok: z.boolean(),
    timedOut: z.boolean(),
    durationMs: z.number().nonnegative().max(600_000),
    stdoutChars: z.number().int().nonnegative(),
    stderr: z.string().max(4000),
  }),
  z.object({
    type: z.literal("paste"),
    clientTs: ClientTs,
    text: z.string().max(20_000),
    source: z.enum(["internal", "external"]),
    blocked: z.boolean(),
  }),
  z.object({ type: z.literal("focus"), clientTs: ClientTs, state: z.enum(["lost", "regained"]) }),
  z.object({ type: z.literal("language"), clientTs: ClientTs, language: Language }),
]);
export type EditorEvent = z.infer<typeof EditorEvent>;

export const LogEditorEventsRequest = z.object({
  courseId: z.string().min(1).max(60),
  asgId: z.string().min(1).max(60),
  qId: z.string().min(1).max(60),
  events: z.array(EditorEvent).min(1).max(50),
});
export type LogEditorEventsRequest = z.infer<typeof LogEditorEventsRequest>;

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizedLines(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim().toLowerCase())
    .filter((l) => l.length >= 4);
}

export interface PasteMatch {
  matched: boolean;
  /** Index into the AI texts of the best match, or null. */
  index: number | null;
  /** Share of the pasted text's lines found in that AI text (1 for a verbatim substring). */
  overlap: number;
}

/** Minimum length for a paste to be compared at all; shorter pastes (a name, a number) are noise. */
export const MIN_PASTE_CHARS = 20;
export const LINE_OVERLAP_THRESHOLD = 0.6;

/**
 * Does a pasted text come from an AI answer? True when, ignoring whitespace
 * and case, the paste appears verbatim in an answer, or when at least 60% of
 * its lines do (students often paste a code block and edit a line or two).
 */
export function matchPasteToAi(pasted: string, aiTexts: readonly string[]): PasteMatch {
  const p = normalize(pasted);
  if (p.length < MIN_PASTE_CHARS) return { matched: false, index: null, overlap: 0 };
  const lines = normalizedLines(pasted);
  let best: PasteMatch = { matched: false, index: null, overlap: 0 };
  aiTexts.forEach((ai, index) => {
    if (normalize(ai).includes(p)) {
      if (best.overlap < 1) best = { matched: true, index, overlap: 1 };
      return;
    }
    if (lines.length === 0) return;
    const aiLines = new Set(normalizedLines(ai));
    const overlap = lines.filter((l) => aiLines.has(l)).length / lines.length;
    if (overlap > best.overlap) best = { matched: overlap >= LINE_OVERLAP_THRESHOLD, index, overlap };
  });
  return best.matched ? best : { matched: false, index: best.index, overlap: best.overlap };
}
