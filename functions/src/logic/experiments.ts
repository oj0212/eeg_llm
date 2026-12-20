/**
 * Experiment engine: masked model behaviour per randomized arm.
 * - Each student gets a base arm index, balanced within their stratum
 *   (section, or the whole class) by seeded shuffling, so allocation is
 *   reproducible from the seed.
 * - For a crossover, each assignment has an offset: the arm used on that
 *   assignment is (base + offset) mod arms. Offset 0 everywhere = between-subjects.
 * - Late joiners go to the least-filled arm of their stratum.
 */
import { z } from "zod";
import { ModelKey } from "@platform/shared";

export const Arm = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,30}$/, "lowercase letters, digits and dashes"),
  label: z.string().trim().min(1).max(80),
  /** Appended to the system prompt for this arm. Empty = control behaviour. */
  instructions: z.string().max(8000).default(""),
});
export type Arm = z.infer<typeof Arm>;

export const ExperimentConfig = z
  .object({
    name: z.string().trim().min(1).max(120),
    arms: z.array(Arm).min(2).max(6),
    /** Which models are masked; other models behave normally for everyone. */
    targetModels: z.array(ModelKey).min(1),
    /** Assignments the experiment applies to; empty = every assignment in the course. */
    assignments: z.array(z.string().min(1)).default([]),
    stratifyBy: z.enum(["section", "none"]).default("section"),
    /** asgId -> rotation offset for a crossover design. Missing = 0. */
    crossover: z.record(z.string(), z.number().int().min(0).max(5)).default({}),
    seed: z.string().trim().min(1).max(64),
  })
  .superRefine((c, ctx) => {
    const ids = c.arms.map((a) => a.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: ["arms"], message: "arm ids must be unique" });
  });
export type ExperimentConfig = z.infer<typeof ExperimentConfig>;

/** Deterministic 32-bit hash of a string (FNV-1a). */
export function hashSeed(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Small seeded PRNG (mulberry32), returns floats in [0, 1). */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export interface Participant {
  uid: string;
  section?: string | null;
}

export function stratumOf(p: Participant, stratifyBy: ExperimentConfig["stratifyBy"]): string {
  return stratifyBy === "section" ? (p.section ?? "none") : "all";
}

/**
 * Balanced allocation: within each stratum, students are shuffled with the
 * seed and dealt round-robin to arms. The dealing starts at a seeded arm per
 * stratum so leftover students do not always land in arm 0.
 */
export function allocate(participants: readonly Participant[], config: Pick<ExperimentConfig, "arms" | "stratifyBy" | "seed">): Map<string, number> {
  const byStratum = new Map<string, string[]>();
  for (const p of participants) {
    const s = stratumOf(p, config.stratifyBy);
    byStratum.set(s, [...(byStratum.get(s) ?? []), p.uid]);
  }
  const out = new Map<string, number>();
  const n = config.arms.length;
  for (const stratum of [...byStratum.keys()].sort()) {
    const rand = prng(hashSeed(`${config.seed}|${stratum}`));
    const start = Math.floor(rand() * n);
    // Sort first so the input order never affects the result.
    shuffle([...byStratum.get(stratum)!].sort(), rand).forEach((uid, i) => out.set(uid, (start + i) % n));
  }
  return out;
}

/** Arm index for a late joiner: the least-filled arm of their stratum, lowest index on ties. */
export function lateJoinerArm(countsInStratum: readonly number[]): number {
  let best = 0;
  countsInStratum.forEach((c, i) => {
    if (c < countsInStratum[best]!) best = i;
  });
  return best;
}

export function armIndexFor(base: number, asgId: string, config: Pick<ExperimentConfig, "arms" | "crossover">): number {
  return (base + (config.crossover[asgId] ?? 0)) % config.arms.length;
}

export function appliesTo(config: Pick<ExperimentConfig, "assignments" | "targetModels">, asgId: string, model: ModelKey): boolean {
  return (config.assignments.length === 0 || config.assignments.includes(asgId)) && config.targetModels.includes(model);
}

/** Two active experiments must never both apply to the same assignment and model. */
export function overlaps(a: Pick<ExperimentConfig, "assignments" | "targetModels">, b: Pick<ExperimentConfig, "assignments" | "targetModels">): boolean {
  const models = a.targetModels.some((m) => b.targetModels.includes(m));
  const asgs = a.assignments.length === 0 || b.assignments.length === 0 || a.assignments.some((x) => b.assignments.includes(x));
  return models && asgs;
}

/** Arm sizes per stratum, for the balance table. */
export function balanceTable(participants: readonly Participant[], allocation: ReadonlyMap<string, number>, config: Pick<ExperimentConfig, "arms" | "stratifyBy">): Record<string, number[]> {
  const table: Record<string, number[]> = {};
  for (const p of participants) {
    const arm = allocation.get(p.uid);
    if (arm === undefined) continue;
    const s = stratumOf(p, config.stratifyBy);
    table[s] ??= config.arms.map(() => 0);
    table[s]![arm]! += 1;
  }
  return table;
}
