/** Turns stored editor events into a timeline for code replay. */
export interface StoredEvent {
  type: "snapshot" | "run" | "paste" | "focus" | "language";
  serverTs: number;
  seq: number;
  clientTs: number;
  code?: string;
  language?: string;
  ok?: boolean;
  timedOut?: boolean;
  stderr?: string;
  text?: string;
  source?: "internal" | "external";
  blocked?: boolean;
  aiMatch?: { matched: boolean; overlap: number; sessionId: string | null; turnId: string | null };
  state?: "lost" | "regained";
}

export interface ReplayFrame {
  ts: number;
  code: string;
  language: string;
  /** Events between the previous snapshot and this one. */
  events: StoredEvent[];
}

/** Orders events, then groups them under the snapshot that follows them. */
export function buildReplay(events: readonly StoredEvent[]): ReplayFrame[] {
  const sorted = [...events].sort((a, b) => a.serverTs - b.serverTs || a.seq - b.seq || a.clientTs - b.clientTs);
  const frames: ReplayFrame[] = [];
  let pending: StoredEvent[] = [];
  let last = { code: "", language: "python" };
  for (const e of sorted) {
    if (e.type === "snapshot") {
      last = { code: e.code ?? "", language: e.language ?? last.language };
      frames.push({ ts: e.clientTs, ...last, events: pending });
      pending = [];
    } else {
      pending.push(e);
    }
  }
  if (pending.length > 0) frames.push({ ts: pending[pending.length - 1]!.clientTs, ...last, events: pending });
  return frames;
}

export interface ReplaySummary {
  snapshots: number;
  runs: number;
  failedRuns: number;
  pastes: number;
  aiPastes: number;
  externalPastes: number;
  blockedPastes: number;
  focusLosses: number;
}

export function summarize(events: readonly StoredEvent[]): ReplaySummary {
  const count = (f: (e: StoredEvent) => boolean) => events.filter(f).length;
  return {
    snapshots: count((e) => e.type === "snapshot"),
    runs: count((e) => e.type === "run"),
    failedRuns: count((e) => e.type === "run" && e.ok === false),
    pastes: count((e) => e.type === "paste"),
    aiPastes: count((e) => e.type === "paste" && e.aiMatch?.matched === true),
    externalPastes: count((e) => e.type === "paste" && e.source === "external"),
    blockedPastes: count((e) => e.type === "paste" && e.blocked === true),
    focusLosses: count((e) => e.type === "focus" && e.state === "lost"),
  };
}
